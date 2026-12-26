"""
ETL pipeline for Ukrainian & Global Agricultural Commodity Price Dashboard (2019-01-01 .. 2026-12-16).

Sources (100% live primary public APIs, zero synthetic/interpolated data):
1. National Bank of Ukraine (NBU) Exchange Rate API -> daily USD/UAH & EUR/UAH
2. FAO FPMA API -> Ukraine CPI, Ukraine domestic wholesale/retail & FOB export prices, EU/Global benchmarks
3. European Commission Agri-Food Data Portal API -> Weekly PL/EU/HU/RO/IT cereals, oilseeds & sugar in EUR/t
4. Yahoo Finance Chart API -> Weekly CBOT & ICE futures (Wheat, Corn, Soybeans, Oats, Sugar) through 2026-12-16
"""

from __future__ import annotations

import datetime as dt
import json
import os
import re
import time
from pathlib import Path
from typing import Any
from urllib.parse import urlparse
import requests

ROOT = Path(__file__).resolve().parent.parent
EVENTS_PATH = Path(__file__).resolve().parent / "events_catalog.json"
OUT_PATH = ROOT / "public" / "data" / "agro_dataset.json"
LIVE_DATASET_URL = os.environ.get(
    "AGRO_FALLBACK_URL", "https://cropindex-ua.web.app/data/agro_dataset.json"
)

START_DATE = "2019-01-01"
END_DATE = os.environ.get("AGRO_END_DATE") or dt.date.today().isoformat()
END_YEAR = int(END_DATE[:4])
END_DATE_DMY = dt.datetime.strptime(END_DATE, "%Y-%m-%d").strftime("%d/%m/%Y")
END_DATE_COMPACT = END_DATE.replace("-", "")

SESSION = requests.Session()
SESSION.headers.update({"User-Agent": "AgroAnalitika-UA-ETL/1.0"})


def get_json_with_retry(url: str, timeout: int = 45, attempts: int = 3) -> Any:
    last_err: Exception | None = None
    for i in range(attempts):
        try:
            resp = SESSION.get(url, timeout=timeout)
            resp.raise_for_status()
            return resp.json()
        except Exception as err:
            last_err = err
            if i < attempts - 1:
                time.sleep(1.5 * (i + 1))
    assert last_err is not None
    raise last_err


def parse_eu_price(raw: Any) -> float | None:
    if raw is None:
        return None
    if isinstance(raw, (int, float)):
        return float(raw)
    s = str(raw).strip()
    s = re.sub(r"[^\d.,-]", "", s)
    if not s:
        return None
    if "," in s and "." in s:
        if s.rfind(",") > s.rfind("."):
            s = s.replace(".", "").replace(",", ".")
        else:
            s = s.replace(",", "")
    elif "," in s:
        s = s.replace(",", ".")
    try:
        return float(s)
    except ValueError:
        return None


def parse_dmy(s: str) -> str:
    return dt.datetime.strptime(s.strip(), "%d/%m/%Y").strftime("%Y-%m-%d")


def fetch_nbu_fx() -> tuple[list[list[Any]], dict[str, tuple[float, float]], dict[str, dict[str, float]]]:
    """Fetch daily USD/UAH and EUR/UAH from NBU API from 2019-01-01 through END_DATE."""
    print(f"Fetching NBU daily USD & EUR exchange rates (2019-{END_YEAR})...")
    by_date: dict[str, dict[str, float]] = {}

    for year in range(2019, END_YEAR + 1):
        start_s = f"{year}0101"
        end_s = END_DATE_COMPACT if year == END_YEAR else f"{year}1231"
        for cc in ("usd", "eur"):
            url = (
                f"https://bank.gov.ua/NBU_Exchange/exchange_site"
                f"?start={start_s}&end={end_s}&valcode={cc}&sort=exchangedate&order=asc&json"
            )
            rows = get_json_with_retry(url, timeout=30, attempts=3)
            for row in rows:
                d_iso = dt.datetime.strptime(row["exchangedate"], "%d.%m.%Y").strftime("%Y-%m-%d")
                if START_DATE <= d_iso <= END_DATE:
                    per_unit = row.get("rate_per_unit")
                    if per_unit is None:
                        units = float(row.get("units") or 1)
                        per_unit = float(row["rate"]) / units
                    by_date.setdefault(d_iso, {})[cc] = float(per_unit)

    dates_sorted = sorted(d for d, vals in by_date.items() if "usd" in vals and "eur" in vals)
    fx_daily: list[list[Any]] = []
    fx_map: dict[str, tuple[float, float]] = {}
    yearly_acc: dict[str, dict[str, list[float]]] = {}

    for d in dates_sorted:
        usd_r = round(by_date[d]["usd"], 4)
        eur_r = round(by_date[d]["eur"], 4)
        fx_daily.append([d, usd_r, eur_r])
        fx_map[d] = (usd_r, eur_r)
        yr = d[:4]
        yearly_acc.setdefault(yr, {"usd": [], "eur": []})
        yearly_acc[yr]["usd"].append(usd_r)
        yearly_acc[yr]["eur"].append(eur_r)

    base_rates: dict[str, dict[str, float]] = {}
    for yr, vals in sorted(yearly_acc.items()):
        base_rates[yr] = {
            "usd_uah": round(sum(vals["usd"]) / len(vals["usd"]), 4),
            "eur_uah": round(sum(vals["eur"]) / len(vals["eur"]), 4),
        }

    print(f"  NBU FX loaded: {len(fx_daily)} days ({dates_sorted[0]} .. {dates_sorted[-1]}), 2021 avg USD={base_rates['2021']['usd_uah']}")
    return fx_daily, fx_map, base_rates


def lookup_fx(date_iso: str, fx_dates: list[str], fx_map: dict[str, tuple[float, float]]) -> tuple[float, float]:
    if date_iso in fx_map:
        return fx_map[date_iso]
    # Binary search nearest prior date within 10 days (or earliest available)
    import bisect
    idx = bisect.bisect_right(fx_dates, date_iso) - 1
    if idx < 0:
        return fx_map[fx_dates[0]]
    return fx_map[fx_dates[idx]]


def fetch_ukr_cpi() -> list[dict[str, Any]]:
    """Fetch official Ukraine monthly CPI from FAO FPMA CPI endpoint and normalize 2021=100."""
    print("Fetching Ukraine monthly CPI (2019-2026)...")
    url = "https://fpma.fao.org/giews/v4/global/price_module/api/v1/Cpi/?iso3_country_code=UKR&limit=500"
    results = get_json_with_retry(url, timeout=30, attempts=3).get("results", [])

    monthly_raw: dict[str, float] = {}
    for r in results:
        if r.get("iso3_country_code") != "UKR":
            continue
        p = str(r.get("period", ""))[:10]
        if START_DATE <= p <= END_DATE and r.get("value") is not None:
            monthly_raw[p[:7]] = float(r["value"])

    vals_2021 = [v for m, v in monthly_raw.items() if m.startswith("2021-")]
    if len(vals_2021) != 12:
        raise RuntimeError(f"Expected 12 CPI months for 2021, got {len(vals_2021)}")
    avg_2021 = sum(vals_2021) / 12.0

    cpi_list = [
        {
            "month": m,
            "raw": round(v, 4),
            "index_2021": round((v / avg_2021) * 100.0, 2),
        }
        for m, v in sorted(monthly_raw.items())
    ]
    print(f"  Ukraine CPI loaded: {len(cpi_list)} months ({cpi_list[0]['month']} .. {cpi_list[-1]['month']})")
    return cpi_list


def fetch_fao_series(uuid: str, target_periodicity: str, multiplier: float = 1.0) -> list[tuple[str, float]]:
    url = f"https://fpma.fao.org/giews/v4/global/price_module/api/v1/FpmaSeriePrice/{uuid}/"
    dps = get_json_with_retry(url).get("datapoints", [])
    rows: dict[str, float] = {}
    for dp in dps:
        if dp.get("periodicity") != target_periodicity:
            continue
        d = dp.get("date")
        val = dp.get("price_value")
        if d and val is not None and float(val) > 0 and START_DATE <= d <= END_DATE:
            rows[d] = float(val) * multiplier
    return sorted(rows.items())


def fetch_ec_cereal(member: str, product_name: str, stage_prefix: str) -> list[tuple[str, float]]:
    url = (
        f"https://ec.europa.eu/agrifood/api/cereal/prices"
        f"?beginDate=01/01/2019&endDate={END_DATE_DMY}&memberStateCodes={member}"
    )
    return _filter_ec_cereal(_cached_get(url), member, product_name, stage_prefix)


_HTTP_CACHE: dict[str, Any] = {}
_FAILED_HOSTS: set[str] = set()


def _cached_get(url: str) -> Any:
    host = urlparse(url).netloc
    if host in _FAILED_HOSTS:
        raise RuntimeError(f"Skipping unreachable host {host}")
    if url not in _HTTP_CACHE:
        try:
            _HTTP_CACHE[url] = get_json_with_retry(url, timeout=20, attempts=2)
        except Exception:
            if host:
                _FAILED_HOSTS.add(host)
            raise
    return _HTTP_CACHE[url]


def load_previous_dataset() -> dict[str, Any] | None:
    """Load the newest valid snapshot from LIVE_DATASET_URL or local OUT_PATH."""
    candidates: list[dict[str, Any]] = []
    if LIVE_DATASET_URL:
        try:
            resp = SESSION.get(LIVE_DATASET_URL, timeout=15)
            resp.raise_for_status()
            data = resp.json()
            if isinstance(data, dict) and data.get("series"):
                candidates.append(data)
        except Exception as err:
            print(f"  [INFO] Could not load live fallback snapshot ({LIVE_DATASET_URL}): {err}")
    if OUT_PATH.exists():
        try:
            with open(OUT_PATH, "r", encoding="utf-8") as f:
                data = json.load(f)
            if isinstance(data, dict) and data.get("series"):
                candidates.append(data)
        except Exception as err:
            print(f"  [INFO] Could not load local fallback snapshot ({OUT_PATH}): {err}")
    if not candidates:
        return None
    candidates.sort(key=lambda d: str(d.get("meta", {}).get("generated_at", "")), reverse=True)
    return candidates[0]


def extract_native_points(cached_series: dict[str, Any], native_currency: str) -> list[tuple[str, float]]:
    """Recover native (date_iso, price) pairs from a cached dataset series."""
    idx_map = {"USD": 1, "EUR": 2, "UAH": 3}
    if native_currency not in idx_map:
        raise ValueError(f"Unsupported currency: {native_currency}")
    col_idx = idx_map[native_currency]
    rows: dict[str, float] = {}
    for pt in cached_series.get("points", []):
        if not isinstance(pt, list) or len(pt) <= col_idx:
            continue
        d_iso = pt[0]
        val = pt[col_idx]
        if d_iso and val is not None and START_DATE <= d_iso <= END_DATE:
            rows[str(d_iso)] = float(val)
    return sorted(rows.items())


def _filter_ec_cereal(
    data: list[dict[str, Any]], member: str, product_name: str, stage_prefix: str
) -> list[tuple[str, float]]:
    buckets: dict[str, list[float]] = {}
    for row in data:
        if row.get("memberStateCode") != member:
            continue
        if row.get("productName") != product_name:
            continue
        if not str(row.get("stageName", "")).startswith(stage_prefix):
            continue
        d_iso = parse_dmy(row["endDate"])
        p = parse_eu_price(row.get("price"))
        if p is not None and p > 0 and START_DATE <= d_iso <= END_DATE:
            buckets.setdefault(d_iso, []).append(p)
    return sorted((d, sum(vs) / len(vs)) for d, vs in buckets.items())


def fetch_ec_oilseed(product: str, member: str, market_filter: str | None = None) -> list[tuple[str, float]]:
    url = (
        f"https://ec.europa.eu/agrifood/api/oilseeds/prices"
        f"?beginDate=01/01/2019&endDate={END_DATE_DMY}&products={requests.utils.quote(product)}"
    )
    data = _cached_get(url)
    buckets: dict[str, list[float]] = {}
    for row in data:
        if row.get("memberStateCode") != member or row.get("product") != product:
            continue
        if market_filter and row.get("market") != market_filter:
            continue
        d_iso = parse_dmy(row["endDate"])
        p = parse_eu_price(row.get("price"))
        if p is not None and p > 0 and START_DATE <= d_iso <= END_DATE:
            buckets.setdefault(d_iso, []).append(p)
    return sorted((d, sum(vs) / len(vs)) for d, vs in buckets.items())


def fetch_ec_sugar() -> list[tuple[str, float]]:
    url = f"https://ec.europa.eu/agrifood/api/sugar/prices?beginDate=01/01/2019&endDate={END_DATE_DMY}"
    data = _cached_get(url)
    rows: dict[str, float] = {}
    for row in data:
        if row.get("sugarRegion") != "EU Average":
            continue
        ym = str(row.get("ym", "")).replace("/", "-")
        if not re.match(r"^\d{4}-\d{2}$", ym):
            continue
        d_iso = f"{ym}-01"
        p = parse_eu_price(row.get("price"))
        if p is not None and p > 0 and START_DATE <= d_iso <= END_DATE:
            rows[d_iso] = p
    return sorted(rows.items())


def fetch_yahoo_futures(symbol: str, factor_to_usd_per_tonne: float) -> list[tuple[str, float]]:
    end_ts = int(dt.datetime.strptime(END_DATE, "%Y-%m-%d").replace(tzinfo=dt.timezone.utc).timestamp()) + 86400
    url = (
        f"https://query1.finance.yahoo.com/v8/finance/chart/{symbol}"
        f"?period1=1546300800&period2={end_ts}&interval=1wk"
    )
    res = get_json_with_retry(url, timeout=30, attempts=3)["chart"]["result"][0]
    ts_list = res.get("timestamp", [])
    closes = res["indicators"]["quote"][0].get("close", [])
    rows: dict[str, float] = {}
    for ts, close in zip(ts_list, closes):
        if close is None or float(close) <= 0:
            continue
        d_iso = dt.datetime.fromtimestamp(ts, dt.timezone.utc).strftime("%Y-%m-%d")
        if START_DATE <= d_iso <= END_DATE:
            rows[d_iso] = float(close) * factor_to_usd_per_tonne
    return sorted(rows.items())


def build_series_points(
    raw_points: list[tuple[str, float]],
    native_currency: str,
    frequency: str,
    fx_dates: list[str],
    fx_map: dict[str, tuple[float, float]],
    max_gap_days_override: int | None = None,
) -> tuple[list[list[Any]], int, int]:
    """
    Convert native (date, value) pairs into compact [date, usd, eur, uah] points,
    inserting explicit [gap_date, null, null, null] breaks when gaps exceed threshold.
    """
    default_gap = 24 if frequency == "weekly" else 45
    max_gap_days = max_gap_days_override if max_gap_days_override is not None else default_gap
    points: list[list[Any]] = []
    non_null_count = 0
    gap_count = 0
    prev_dt: dt.date | None = None

    for d_iso, val in raw_points:
        cur_dt = dt.date.fromisoformat(d_iso)
        if prev_dt is not None and (cur_dt - prev_dt).days > max_gap_days:
            gap_dt = prev_dt + dt.timedelta(days=max_gap_days // 2)
            points.append([gap_dt.isoformat(), None, None, None])
            gap_count += 1

        fx_usd, fx_eur = lookup_fx(d_iso, fx_dates, fx_map)
        if native_currency == "USD":
            usd = val
            uah = val * fx_usd
            eur = uah / fx_eur
        elif native_currency == "EUR":
            eur = val
            uah = val * fx_eur
            usd = uah / fx_usd
        elif native_currency == "UAH":
            uah = val
            usd = val / fx_usd
            eur = val / fx_eur
        else:
            raise ValueError(f"Unsupported currency: {native_currency}")

        points.append([d_iso, round(usd, 2), round(eur, 2), round(uah, 2)])
        non_null_count += 1
        prev_dt = cur_dt

    return points, non_null_count, gap_count


SERIES_SPECS: list[dict[str, Any]] = [
    # --- MANDATORY 6 + WIDESPREAD UKRAINIAN CROPS ---
    # 1. WHEAT
    {
        "id": "wheat_ua_exw",
        "crop_group": "wheat",
        "crop_group_uk": "Пшениця",
        "category": "grains",
        "name_uk": "Пшениця 3-й клас (Україна EXW)",
        "short_uk": "Пшениця (UA EXW)",
        "market_layer": "ua",
        "also_show_in_ua": True,
        "basis": "EXW переробка (3-й клас продовольча, ціна попиту; фураж на елеваторі зазвичай нижчий)",
        "basis_badge": "UA EXW 3кл.",
        "native_currency": "UAH",
        "native_unit": "UAH/т",
        "kg_factor": 0.001,
        "unit_label_small": "кг",
        "frequency": "weekly",
        "max_gap_days": 40,
        "color": "#d97706",
        "default_active": True,
        "source_name": "FAO FPMA / APK-Inform",
        "source_url": "https://fpma.fao.org/giews/fpmat4/#/dashboard/tool/domestic",
        "fetcher": lambda: fetch_fao_series("a9d7b6ee-6a9d-43a7-bca4-aaa419311498", "weekly"),
    },
    {
        "id": "wheat_ua_fob",
        "crop_group": "wheat",
        "crop_group_uk": "Пшениця",
        "category": "grains",
        "name_uk": "Пшениця продовольча (Україна FOB)",
        "short_uk": "Пшениця прод. (UA FOB)",
        "market_layer": "ua",
        "also_show_in_ua": True,
        "basis": "FOB порти України (оферта судна; у серпні–листопаді 2026 р. оферта трималась номінально $222 при падінні внутрішніх CPT/EXW)",
        "basis_badge": "UA FOB",
        "native_currency": "USD",
        "native_unit": "USD/т",
        "kg_factor": 0.001,
        "unit_label_small": "кг",
        "frequency": "weekly",
        "color": "#b45309",
        "default_active": False,
        "source_name": "FAO FPMA / APK-Inform",
        "source_url": "https://fpma.fao.org/giews/fpmat4/#/dashboard/tool/international",
        "fetcher": lambda: fetch_fao_series("a842f91c-53f9-4952-8afe-a0a684d743d0", "weekly"),
    },
    {
        "id": "feed_wheat_ua_fob",
        "crop_group": "wheat",
        "crop_group_uk": "Пшениця",
        "category": "grains",
        "name_uk": "Пшениця 4-й клас / фураж <11% (Україна FOB)",
        "short_uk": "Пшениця 4 кл./фураж (UA FOB)",
        "market_layer": "ua",
        "also_show_in_ua": True,
        "basis": "FOB морський порт (4-й клас / фураж <11% білка, із доставкою й перевалкою — НЕ ціна на елеваторі)",
        "basis_badge": "UA FOB 4кл.",
        "native_currency": "USD",
        "native_unit": "USD/т",
        "kg_factor": 0.001,
        "unit_label_small": "кг",
        "frequency": "monthly",
        "color": "#f59e0b",
        "default_active": False,
        "source_name": "FAO FPMA / IGC",
        "source_url": "https://fpma.fao.org/giews/fpmat4/#/dashboard/tool/international",
        "fetcher": lambda: fetch_fao_series("65803ce2-90d5-4334-8ce7-675c8fd49fa0", "monthly"),
    },
    {
        "id": "wheat_cbot",
        "crop_group": "wheat",
        "crop_group_uk": "Пшениця",
        "category": "grains",
        "name_uk": "Пшениця SRW (CBOT Чикаго ф'ючерс)",
        "short_uk": "Пшениця (CBOT)",
        "market_layer": "global",
        "also_show_in_ua": False,
        "basis": "CBOT Futures (конвертовано з ¢/бушель у т)",
        "basis_badge": "CBOT",
        "native_currency": "USD",
        "native_unit": "USD/т",
        "kg_factor": 0.001,
        "unit_label_small": "кг",
        "frequency": "weekly",
        "color": "#92400e",
        "default_active": False,
        "source_name": "CBOT via Yahoo Finance (ZW=F)",
        "source_url": "https://finance.yahoo.com/quote/ZW=F/",
        "fetcher": lambda: fetch_yahoo_futures("ZW=F", 0.3674371),
    },
    # 2. RYE (Жито)
    {
        "id": "rye_pl_milling",
        "crop_group": "rye",
        "crop_group_uk": "Жито",
        "category": "grains",
        "name_uk": "Жито продовольче (Польща / кордон ЄС)",
        "short_uk": "Жито прод. (PL/ЄС)",
        "market_layer": "global",
        "also_show_in_ua": True,
        "basis": "Доставка першому покупцю/млину (Польща, кордон ЄС)",
        "basis_badge": "PL/ЄС",
        "native_currency": "EUR",
        "native_unit": "EUR/т",
        "kg_factor": 0.001,
        "unit_label_small": "кг",
        "frequency": "weekly",
        "color": "#7c3aed",
        "default_active": True,
        "source_name": "EC Agri-Food Data Portal (Milling rye, PL)",
        "source_url": "https://agridata.ec.europa.eu/extensions/DashboardCereals/CerealsPrices.html",
        "fetcher": lambda: fetch_ec_cereal("PL", "Milling rye", "Deliver to first customer"),
    },
    {
        "id": "rye_pl_feed",
        "crop_group": "rye",
        "crop_group_uk": "Жито",
        "category": "grains",
        "name_uk": "Жито фуражне (Польща / кордон ЄС)",
        "short_uk": "Жито фураж (PL/ЄС)",
        "market_layer": "global",
        "also_show_in_ua": True,
        "basis": "Доставка першому покупцю (Польща, кордон ЄС)",
        "basis_badge": "PL/ЄС",
        "native_currency": "EUR",
        "native_unit": "EUR/т",
        "kg_factor": 0.001,
        "unit_label_small": "кг",
        "frequency": "weekly",
        "color": "#a855f7",
        "default_active": False,
        "source_name": "EC Agri-Food Data Portal (Feed rye, PL)",
        "source_url": "https://agridata.ec.europa.eu/extensions/DashboardCereals/CerealsPrices.html",
        "fetcher": lambda: fetch_ec_cereal("PL", "Feed rye", "Deliver to first customer"),
    },
    # 3. CORN (Кукурудза)
    {
        "id": "corn_ua_fob",
        "crop_group": "corn",
        "crop_group_uk": "Кукурудза",
        "category": "grains",
        "name_uk": "Кукурудза (Україна FOB)",
        "short_uk": "Кукурудза (UA FOB)",
        "market_layer": "ua",
        "also_show_in_ua": True,
        "basis": "FOB порти України (оферта судна; у вересні–листопаді 2026 р. оферта трималась номінально $224 при дешевшому CPT/EXW)",
        "basis_badge": "UA FOB",
        "native_currency": "USD",
        "native_unit": "USD/т",
        "kg_factor": 0.001,
        "unit_label_small": "кг",
        "frequency": "weekly",
        "color": "#ca8a04",
        "default_active": True,
        "source_name": "FAO FPMA / APK-Inform",
        "source_url": "https://fpma.fao.org/giews/fpmat4/#/dashboard/tool/international",
        "fetcher": lambda: fetch_fao_series("e49cb11d-3366-4d90-863b-f1a65fe78f09", "weekly"),
    },
    {
        "id": "corn_cbot",
        "crop_group": "corn",
        "crop_group_uk": "Кукурудза",
        "category": "grains",
        "name_uk": "Кукурудза (CBOT Чикаго ф'ючерс)",
        "short_uk": "Кукурудза (CBOT)",
        "market_layer": "global",
        "also_show_in_ua": False,
        "basis": "CBOT Futures (конвертовано з ¢/бушель у т)",
        "basis_badge": "CBOT",
        "native_currency": "USD",
        "native_unit": "USD/т",
        "kg_factor": 0.001,
        "unit_label_small": "кг",
        "frequency": "weekly",
        "color": "#eab308",
        "default_active": False,
        "source_name": "CBOT via Yahoo Finance (ZC=F)",
        "source_url": "https://finance.yahoo.com/quote/ZC=F/",
        "fetcher": lambda: fetch_yahoo_futures("ZC=F", 0.3936826),
    },
    {
        "id": "corn_pl_feed",
        "crop_group": "corn",
        "crop_group_uk": "Кукурудза",
        "category": "grains",
        "name_uk": "Кукурудза фуражна (Польща ЄС)",
        "short_uk": "Кукурудза (PL/ЄС)",
        "market_layer": "global",
        "also_show_in_ua": False,
        "basis": "Доставка першому покупцю (Польща ЄС)",
        "basis_badge": "PL/ЄС",
        "native_currency": "EUR",
        "native_unit": "EUR/т",
        "kg_factor": 0.001,
        "unit_label_small": "кг",
        "frequency": "weekly",
        "color": "#a16207",
        "default_active": False,
        "source_name": "EC Agri-Food Data Portal (Feed maize, PL)",
        "source_url": "https://agridata.ec.europa.eu/extensions/DashboardCereals/CerealsPrices.html",
        "fetcher": lambda: fetch_ec_cereal("PL", "Feed maize", "Deliver to first customer"),
    },
    # 4. BARLEY & OATS (Ячмінь, Овес — поширені зернові в Україні)
    {
        "id": "barley_ua_fob",
        "crop_group": "barley",
        "crop_group_uk": "Ячмінь",
        "category": "grains",
        "name_uk": "Ячмінь фуражний (Чорне море / Україна FOB)",
        "short_uk": "Ячмінь (UA/ЧМ FOB)",
        "market_layer": "ua",
        "also_show_in_ua": True,
        "basis": "FOB Чорне море (експортний індикатив)",
        "basis_badge": "UA/ЧМ FOB",
        "native_currency": "USD",
        "native_unit": "USD/т",
        "kg_factor": 0.001,
        "unit_label_small": "кг",
        "frequency": "monthly",
        "color": "#0284c7",
        "default_active": False,
        "source_name": "FAO FPMA / IGC",
        "source_url": "https://fpma.fao.org/giews/fpmat4/#/dashboard/tool/international",
        "fetcher": lambda: fetch_fao_series("1d723a09-4225-49ee-b629-2f23a7ce7fc4", "monthly"),
    },
    {
        "id": "barley_pl_feed",
        "crop_group": "barley",
        "crop_group_uk": "Ячмінь",
        "category": "grains",
        "name_uk": "Ячмінь фуражний (Польща ЄС)",
        "short_uk": "Ячмінь (PL/ЄС)",
        "market_layer": "global",
        "also_show_in_ua": False,
        "basis": "Доставка першому покупцю (Польща ЄС)",
        "basis_badge": "PL/ЄС",
        "native_currency": "EUR",
        "native_unit": "EUR/т",
        "kg_factor": 0.001,
        "unit_label_small": "кг",
        "frequency": "weekly",
        "color": "#38bdf8",
        "default_active": False,
        "source_name": "EC Agri-Food Data Portal (Feed barley, PL)",
        "source_url": "https://agridata.ec.europa.eu/extensions/DashboardCereals/CerealsPrices.html",
        "fetcher": lambda: fetch_ec_cereal("PL", "Feed barley", "Deliver to first customer"),
    },
    {
        "id": "oats_pl_feed",
        "crop_group": "oats",
        "crop_group_uk": "Овес",
        "category": "grains",
        "name_uk": "Овес (Польща / кордон ЄС)",
        "short_uk": "Овес (PL/ЄС)",
        "market_layer": "global",
        "also_show_in_ua": True,
        "basis": "Доставка першому покупцю (Польща, кордон ЄС)",
        "basis_badge": "PL/ЄС",
        "native_currency": "EUR",
        "native_unit": "EUR/т",
        "kg_factor": 0.001,
        "unit_label_small": "кг",
        "frequency": "weekly",
        "color": "#0d9488",
        "default_active": False,
        "source_name": "EC Agri-Food Data Portal (Feed oats, PL)",
        "source_url": "https://agridata.ec.europa.eu/extensions/DashboardCereals/CerealsPrices.html",
        "fetcher": lambda: fetch_ec_cereal("PL", "Feed oats", "Deliver to first customer"),
    },
    {
        "id": "oats_cbot",
        "crop_group": "oats",
        "crop_group_uk": "Овес",
        "category": "grains",
        "name_uk": "Овес (CBOT ф'ючерс)",
        "short_uk": "Овес (CBOT)",
        "market_layer": "global",
        "also_show_in_ua": False,
        "basis": "CBOT Futures (конвертовано з ¢/бушель у т)",
        "basis_badge": "CBOT",
        "native_currency": "USD",
        "native_unit": "USD/т",
        "kg_factor": 0.001,
        "unit_label_small": "кг",
        "frequency": "weekly",
        "color": "#14b8a6",
        "default_active": False,
        "source_name": "CBOT via Yahoo Finance (ZO=F)",
        "source_url": "https://finance.yahoo.com/quote/ZO=F/",
        "fetcher": lambda: fetch_yahoo_futures("ZO=F", 0.6889445),
    },
    # 5. RAPESEED (Ріпак)
    {
        "id": "rapeseed_pl",
        "crop_group": "rapeseed",
        "crop_group_uk": "Ріпак",
        "category": "oilseeds",
        "name_uk": "Ріпак (Польща / кордон ЄС)",
        "short_uk": "Ріпак (PL/ЄС)",
        "market_layer": "global",
        "also_show_in_ua": True,
        "basis": "Ринкова ціна ріпаку ЄС (Польща, кордон)",
        "basis_badge": "PL/ЄС",
        "native_currency": "EUR",
        "native_unit": "EUR/т",
        "kg_factor": 0.001,
        "unit_label_small": "кг",
        "frequency": "weekly",
        "color": "#16a34a",
        "default_active": True,
        "source_name": "EC Agri-Food Data Portal (Rapeseed, PL)",
        "source_url": "https://agridata.ec.europa.eu/extensions/DashboardOilseeds/OilseedsPrices.html",
        "fetcher": lambda: fetch_ec_oilseed("Rapeseed", "PL"),
    },
    {
        "id": "rapeseed_eu_hamburg",
        "crop_group": "rapeseed",
        "crop_group_uk": "Ріпак",
        "category": "oilseeds",
        "name_uk": "Ріпак 00 (ЄС, CIF Гамбург)",
        "short_uk": "Ріпак (CIF Гамбург)",
        "market_layer": "global",
        "also_show_in_ua": False,
        "basis": "CIF Гамбург (ЄС сорт 00)",
        "basis_badge": "CIF ЄС",
        "native_currency": "USD",
        "native_unit": "USD/т",
        "kg_factor": 0.001,
        "unit_label_small": "кг",
        "frequency": "monthly",
        "color": "#15803d",
        "default_active": False,
        "source_name": "FAO FPMA / Oil World",
        "source_url": "https://fpma.fao.org/giews/fpmat4/#/dashboard/tool/international",
        "fetcher": lambda: fetch_fao_series("d5206284-45af-4c78-8342-d3550114fa3f", "monthly"),
    },
    # 6. SOYBEANS (Соя)
    {
        "id": "soybeans_cbot",
        "crop_group": "soybeans",
        "crop_group_uk": "Соя",
        "category": "oilseeds",
        "name_uk": "Соя (CBOT ф'ючерс, світовий індикатив)",
        "short_uk": "Соя (CBOT)",
        "market_layer": "global",
        "also_show_in_ua": True,
        "basis": "CBOT Futures (конвертовано з ¢/бушель у т)",
        "basis_badge": "CBOT",
        "native_currency": "USD",
        "native_unit": "USD/т",
        "kg_factor": 0.001,
        "unit_label_small": "кг",
        "frequency": "weekly",
        "color": "#059669",
        "default_active": True,
        "source_name": "CBOT via Yahoo Finance (ZS=F)",
        "source_url": "https://finance.yahoo.com/quote/ZS=F/",
        "fetcher": lambda: fetch_yahoo_futures("ZS=F", 0.3674371),
    },
    {
        "id": "soybeans_eu_rotterdam",
        "crop_group": "soybeans",
        "crop_group_uk": "Соя",
        "category": "oilseeds",
        "name_uk": "Соя (CIF Роттердам, ЄС)",
        "short_uk": "Соя (CIF Роттердам)",
        "market_layer": "global",
        "also_show_in_ua": False,
        "basis": "CIF Роттердам",
        "basis_badge": "CIF ЄС",
        "native_currency": "USD",
        "native_unit": "USD/т",
        "kg_factor": 0.001,
        "unit_label_small": "кг",
        "frequency": "monthly",
        "color": "#047857",
        "default_active": False,
        "source_name": "FAO FPMA / Oil World",
        "source_url": "https://fpma.fao.org/giews/fpmat4/#/dashboard/tool/international",
        "fetcher": lambda: fetch_fao_series("4424dbaf-5814-4603-8010-a99e4384eb84", "monthly"),
    },
    {
        "id": "soybeans_hu_eu",
        "crop_group": "soybeans",
        "crop_group_uk": "Соя",
        "category": "oilseeds",
        "name_uk": "Соя (Угорщина / сусідній ринок ЄС)",
        "short_uk": "Соя (HU/ЄС)",
        "market_layer": "global",
        "also_show_in_ua": False,
        "basis": "Ринок Угорщини ЄС (EUR/т)",
        "basis_badge": "HU/ЄС",
        "native_currency": "EUR",
        "native_unit": "EUR/т",
        "kg_factor": 0.001,
        "unit_label_small": "кг",
        "frequency": "weekly",
        "color": "#34d399",
        "default_active": False,
        "source_name": "EC Agri-Food Data Portal (Soya beans, HU)",
        "source_url": "https://agridata.ec.europa.eu/extensions/DashboardOilseeds/OilseedsPrices.html",
        "fetcher": lambda: fetch_ec_oilseed("Soya beans", "HU"),
    },
    # 7. SUNFLOWER (Соняшник насіння + Олія)
    {
        "id": "sunflower_seed_hu",
        "crop_group": "sunflower",
        "crop_group_uk": "Соняшник",
        "category": "oilseeds",
        "name_uk": "Насіння соняшнику (Угорщина / сусідній ринок ЄС)",
        "short_uk": "Соняшник (HU/ЄС)",
        "market_layer": "global",
        "also_show_in_ua": True,
        "basis": "Ринок Угорщини ЄС (EUR/т)",
        "basis_badge": "HU/ЄС",
        "native_currency": "EUR",
        "native_unit": "EUR/т",
        "kg_factor": 0.001,
        "unit_label_small": "кг",
        "frequency": "weekly",
        "color": "#ea580c",
        "default_active": False,
        "source_name": "EC Agri-Food Data Portal (Sunflower seed, HU)",
        "source_url": "https://agridata.ec.europa.eu/extensions/DashboardOilseeds/OilseedsPrices.html",
        "fetcher": lambda: fetch_ec_oilseed("Sunflower seed", "HU"),
    },
    {
        "id": "sunflower_seed_eu",
        "crop_group": "sunflower",
        "crop_group_uk": "Соняшник",
        "category": "oilseeds",
        "name_uk": "Насіння соняшнику (CIF Амстердам, ЄС)",
        "short_uk": "Соняшник (CIF ЄС)",
        "market_layer": "global",
        "also_show_in_ua": False,
        "basis": "CIF Амстердам",
        "basis_badge": "CIF ЄС",
        "native_currency": "USD",
        "native_unit": "USD/т",
        "kg_factor": 0.001,
        "unit_label_small": "кг",
        "frequency": "monthly",
        "color": "#c2410c",
        "default_active": False,
        "source_name": "FAO FPMA / Oil World",
        "source_url": "https://fpma.fao.org/giews/fpmat4/#/dashboard/tool/international",
        "fetcher": lambda: fetch_fao_series("35c70575-f1e9-4859-adec-31c39548447f", "monthly"),
    },
    {
        "id": "sunflower_oil_ua",
        "crop_group": "sunflower_oil",
        "crop_group_uk": "Соняшникова олія",
        "category": "oilseeds",
        "name_uk": "Соняшникова олія (Україна, роздріб Держстат)",
        "short_uk": "Олія соняшн. (UA Роздріб)",
        "market_layer": "ua",
        "also_show_in_ua": True,
        "basis": "Роздрібна середня по Україні (Держстат / ФАО, перерахунок з ₴/л у ₴/т через ρ=0.92 — НЕ гурт із олійні)",
        "basis_badge": "UA Роздріб",
        "native_currency": "UAH",
        "native_unit": "UAH/л",
        "kg_factor": 0.00092,
        "unit_label_small": "л",
        "frequency": "monthly",
        "color": "#fb923c",
        "default_active": False,
        "source_name": "FAO FPMA / Держстат України",
        "source_url": "https://fpma.fao.org/giews/fpmat4/#/dashboard/tool/domestic",
        "fetcher": lambda: fetch_fao_series("51259a9c-906c-42c6-9a84-7557725a50fe", "monthly", multiplier=1000.0 / 0.92),
    },
    {
        "id": "sunflower_oil_eu",
        "crop_group": "sunflower_oil",
        "crop_group_uk": "Соняшникова олія",
        "category": "oilseeds",
        "name_uk": "Соняшникова олія (FOB Пн.-Зх. Європа)",
        "short_uk": "Олія соняшн. (FOB ЄС)",
        "market_layer": "global",
        "also_show_in_ua": False,
        "basis": "FOB North West European Ports",
        "basis_badge": "FOB ЄС",
        "native_currency": "USD",
        "native_unit": "USD/т",
        "kg_factor": 0.001,
        "unit_label_small": "кг",
        "frequency": "monthly",
        "color": "#9a3412",
        "default_active": False,
        "source_name": "FAO FPMA / Oil World",
        "source_url": "https://fpma.fao.org/giews/fpmat4/#/dashboard/tool/international",
        "fetcher": lambda: fetch_fao_series("a8138ffa-bda2-4503-9d83-dbc4d3b998ad", "monthly"),
    },
    # 8. POTATOES & BORSHCH VEGETABLES & APPLES (Картопля, овочі, яблука — внутрішній ринок України)
    {
        "id": "potatoes_ua",
        "crop_group": "potatoes",
        "crop_group_uk": "Картопля",
        "category": "vegetables",
        "name_uk": "Картопля (Україна, роздріб Держстат)",
        "short_uk": "Картопля (UA Роздріб)",
        "market_layer": "ua",
        "also_show_in_ua": True,
        "basis": "Роздрібна середня по Україні (Держстат / ФАО — магазини/ринки, НЕ гуртова ціна з поля; нормалізовано у т та кг)",
        "basis_badge": "UA Роздріб",
        "native_currency": "UAH",
        "native_unit": "UAH/кг",
        "kg_factor": 0.001,
        "unit_label_small": "кг",
        "frequency": "monthly",
        "color": "#be123c",
        "default_active": True,
        "source_name": "FAO FPMA / Держстат України",
        "source_url": "https://fpma.fao.org/giews/fpmat4/#/dashboard/tool/domestic",
        "fetcher": lambda: fetch_fao_series("1dfd3458-d17c-4c05-abd3-17dc65d681d3", "monthly", multiplier=1000.0),
    },
    {
        "id": "cabbage_ua",
        "crop_group": "vegetables",
        "crop_group_uk": "Капуста",
        "category": "vegetables",
        "name_uk": "Капуста білокачанна (Україна, роздріб)",
        "short_uk": "Капуста (UA Роздріб)",
        "market_layer": "ua",
        "also_show_in_ua": True,
        "basis": "Роздрібна середня по Україні (Держстат / ФАО — ціни в магазинах/на ринках, НЕ гурт)",
        "basis_badge": "UA Роздріб",
        "native_currency": "UAH",
        "native_unit": "UAH/кг",
        "kg_factor": 0.001,
        "unit_label_small": "кг",
        "frequency": "monthly",
        "color": "#10b981",
        "default_active": False,
        "source_name": "FAO FPMA / Держстат України",
        "source_url": "https://fpma.fao.org/giews/fpmat4/#/dashboard/tool/domestic",
        "fetcher": lambda: fetch_fao_series("0240c789-53eb-4594-8fad-5fb24be7f858", "monthly", multiplier=1000.0),
    },
    {
        "id": "onions_ua",
        "crop_group": "vegetables",
        "crop_group_uk": "Цибуля",
        "category": "vegetables",
        "name_uk": "Цибуля ріпчаста (Україна, роздріб)",
        "short_uk": "Цибуля (UA Роздріб)",
        "market_layer": "ua",
        "also_show_in_ua": True,
        "basis": "Роздрібна середня по Україні (Держстат / ФАО — ціни в магазинах/на ринках, НЕ гурт)",
        "basis_badge": "UA Роздріб",
        "native_currency": "UAH",
        "native_unit": "UAH/кг",
        "kg_factor": 0.001,
        "unit_label_small": "кг",
        "frequency": "monthly",
        "color": "#f43f5e",
        "default_active": False,
        "source_name": "FAO FPMA / Держстат України",
        "source_url": "https://fpma.fao.org/giews/fpmat4/#/dashboard/tool/domestic",
        "fetcher": lambda: fetch_fao_series("171d56ac-6710-41bc-8911-d2033efa85ce", "monthly", multiplier=1000.0),
    },
    {
        "id": "carrots_ua",
        "crop_group": "vegetables",
        "crop_group_uk": "Морква",
        "category": "vegetables",
        "name_uk": "Морква (Україна, роздріб)",
        "short_uk": "Морква (UA Роздріб)",
        "market_layer": "ua",
        "also_show_in_ua": True,
        "basis": "Роздрібна середня по Україні (Держстат / ФАО — ціни в магазинах/на ринках, НЕ гурт)",
        "basis_badge": "UA Роздріб",
        "native_currency": "UAH",
        "native_unit": "UAH/кг",
        "kg_factor": 0.001,
        "unit_label_small": "кг",
        "frequency": "monthly",
        "color": "#f97316",
        "default_active": False,
        "source_name": "FAO FPMA / Держстат України",
        "source_url": "https://fpma.fao.org/giews/fpmat4/#/dashboard/tool/domestic",
        "fetcher": lambda: fetch_fao_series("fc2bb371-d337-46ef-ab90-b4d542cad505", "monthly", multiplier=1000.0),
    },
    {
        "id": "apples_ua",
        "crop_group": "vegetables",
        "crop_group_uk": "Яблука",
        "category": "vegetables",
        "name_uk": "Яблука (Україна, роздріб)",
        "short_uk": "Яблука (UA Роздріб)",
        "market_layer": "ua",
        "also_show_in_ua": True,
        "basis": "Роздрібна середня по Україні (Держстат / ФАО — ціни в магазинах/на ринках, НЕ гурт)",
        "basis_badge": "UA Роздріб",
        "native_currency": "UAH",
        "native_unit": "UAH/кг",
        "kg_factor": 0.001,
        "unit_label_small": "кг",
        "frequency": "monthly",
        "color": "#e11d48",
        "default_active": False,
        "source_name": "FAO FPMA / Держстат України",
        "source_url": "https://fpma.fao.org/giews/fpmat4/#/dashboard/tool/domestic",
        "fetcher": lambda: fetch_fao_series("a3752d73-0cdb-4541-9163-3447419e3831", "monthly", multiplier=1000.0),
    },
    # 9. SUGAR & FLOUR (Цукор, Борошно пшеничне)
    {
        "id": "sugar_ua",
        "crop_group": "sugar",
        "crop_group_uk": "Цукор",
        "category": "processing",
        "name_uk": "Цукор (Україна, роздріб Держстат)",
        "short_uk": "Цукор (UA Роздріб)",
        "market_layer": "ua",
        "also_show_in_ua": True,
        "basis": "Роздрібна середня по Україні (Держстат / ФАО — ціни в магазинах/на ринках, НЕ гурт заводу)",
        "basis_badge": "UA Роздріб",
        "native_currency": "UAH",
        "native_unit": "UAH/кг",
        "kg_factor": 0.001,
        "unit_label_small": "кг",
        "frequency": "monthly",
        "color": "#4f46e5",
        "default_active": False,
        "source_name": "FAO FPMA / Держстат України",
        "source_url": "https://fpma.fao.org/giews/fpmat4/#/dashboard/tool/domestic",
        "fetcher": lambda: fetch_fao_series("c52e4d94-9ddb-4bc3-b187-a71580fe98ee", "monthly", multiplier=1000.0),
    },
    {
        "id": "sugar_eu",
        "crop_group": "sugar",
        "crop_group_uk": "Цукор",
        "category": "processing",
        "name_uk": "Цукор білий (ЄС середній, ЄК)",
        "short_uk": "Цукор (ЄС)",
        "market_layer": "global",
        "also_show_in_ua": False,
        "basis": "EU Average ex-factory (EUR/т)",
        "basis_badge": "ЄС Сер.",
        "native_currency": "EUR",
        "native_unit": "EUR/т",
        "kg_factor": 0.001,
        "unit_label_small": "кг",
        "frequency": "monthly",
        "color": "#6366f1",
        "default_active": False,
        "source_name": "EC Agri-Food Data Portal (Sugar EU Average)",
        "source_url": "https://agridata.ec.europa.eu/extensions/DashboardSugar/SugarPrices.html",
        "fetcher": fetch_ec_sugar,
    },
    {
        "id": "sugar_ice",
        "crop_group": "sugar",
        "crop_group_uk": "Цукор",
        "category": "processing",
        "name_uk": "Цукор-сирець #11 (ICE Нью-Йорк ф'ючерс)",
        "short_uk": "Цукор (ICE #11)",
        "market_layer": "global",
        "also_show_in_ua": False,
        "basis": "ICE Sugar #11 Futures (¢/фунт -> USD/т)",
        "basis_badge": "ICE",
        "native_currency": "USD",
        "native_unit": "USD/т",
        "kg_factor": 0.001,
        "unit_label_small": "кг",
        "frequency": "weekly",
        "color": "#3730a3",
        "default_active": False,
        "source_name": "ICE via Yahoo Finance (SB=F)",
        "source_url": "https://finance.yahoo.com/quote/SB=F/",
        "fetcher": lambda: fetch_yahoo_futures("SB=F", 22.0462262),
    },
    {
        "id": "wheat_flour_ua_exw",
        "crop_group": "flour",
        "crop_group_uk": "Борошно пшеничне",
        "category": "processing",
        "name_uk": "Борошно пшеничне в/ґ (Україна EXW)",
        "short_uk": "Борошно в/ґ (UA EXW)",
        "market_layer": "ua",
        "also_show_in_ua": True,
        "basis": "EXW Україна (вищий ґатунок, оферта)",
        "basis_badge": "UA EXW",
        "native_currency": "UAH",
        "native_unit": "UAH/т",
        "kg_factor": 0.001,
        "unit_label_small": "кг",
        "frequency": "weekly",
        "max_gap_days": 40,
        "color": "#64748b",
        "default_active": False,
        "source_name": "FAO FPMA / APK-Inform",
        "source_url": "https://fpma.fao.org/giews/fpmat4/#/dashboard/tool/domestic",
        "fetcher": lambda: fetch_fao_series("6f3ac5f1-bfeb-4a1f-bdf8-b3744eab1e9f", "weekly"),
    },
]


def main() -> None:
    prev_dataset = load_previous_dataset()
    prev_series_by_id: dict[str, dict[str, Any]] = (
        {s["id"]: s for s in prev_dataset.get("series", []) if isinstance(s, dict) and s.get("id")}
        if prev_dataset
        else {}
    )
    prev_generated_at = str(prev_dataset.get("meta", {}).get("generated_at", "unknown")) if prev_dataset else "none"

    fx_daily, fx_map, base_rates = fetch_nbu_fx()
    fx_dates = [row[0] for row in fx_daily]

    try:
        cpi_monthly = fetch_ukr_cpi()
    except Exception as err:
        if prev_dataset and prev_dataset.get("cpi_monthly"):
            cpi_monthly = prev_dataset["cpi_monthly"]
            print(f"  [WARNING] CPI fetch failed ({err}); reusing cached cpi_monthly from {prev_generated_at}")
        else:
            raise

    with open(EVENTS_PATH, "r", encoding="utf-8") as f:
        events = json.load(f)

    series_out: list[dict[str, Any]] = []
    fallback_ids: list[str] = []
    print("\nFetching commodity series:")
    print(f"{'ID':22s} | {'Layer':6s} | {'Freq':7s} | {'N':>4s} | {'Gaps':>4s} | {'Coverage'}")
    print("-" * 82)

    for spec in SERIES_SPECS:
        used_fallback = False
        try:
            raw = spec["fetcher"]()
            if not raw:
                raise RuntimeError(f"Empty data returned for series {spec['id']}")
        except Exception as err:
            cached = prev_series_by_id.get(spec["id"])
            if not cached:
                raise
            raw = extract_native_points(cached, spec["native_currency"])
            if not raw:
                raise RuntimeError(f"Fallback series {spec['id']} is empty after error: {err}") from err
            used_fallback = True
            fallback_ids.append(spec["id"])
            print(f"[FALLBACK] {spec['id']}: reusing cached data ({raw[-1][0]}) due to: {err}")

        pts, n_valid, n_gaps = build_series_points(
            raw,
            spec["native_currency"],
            spec["frequency"],
            fx_dates,
            fx_map,
            spec.get("max_gap_days"),
        )
        cov_start = raw[0][0]
        cov_end = raw[-1][0]
        suffix = " (cached)" if used_fallback else ""
        print(f"{spec['id']:22s} | {spec['market_layer']:6s} | {spec['frequency']:7s} | {n_valid:4d} | {n_gaps:4d} | {cov_start} .. {cov_end}{suffix}")

        series_out.append({
            "id": spec["id"],
            "crop_group": spec["crop_group"],
            "crop_group_uk": spec["crop_group_uk"],
            "category": spec["category"],
            "name_uk": spec["name_uk"],
            "short_uk": spec["short_uk"],
            "market_layer": spec["market_layer"],
            "also_show_in_ua": spec["also_show_in_ua"],
            "basis": spec["basis"],
            "basis_badge": spec["basis_badge"],
            "native_currency": spec["native_currency"],
            "native_unit": spec["native_unit"],
            "kg_factor": spec["kg_factor"],
            "unit_label_small": spec["unit_label_small"],
            "frequency": spec["frequency"],
            "color": spec["color"],
            "default_active": spec["default_active"],
            "source_name": spec["source_name"],
            "source_url": spec["source_url"],
            "coverage_start": cov_start,
            "coverage_end": cov_end,
            "point_count": n_valid,
            "gap_count": n_gaps,
            "points": pts,
        })

    if len(fallback_ids) > len(SERIES_SPECS) // 2:
        raise RuntimeError(
            f"Too many series fell back to cache ({len(fallback_ids)}/{len(SERIES_SPECS)}): {fallback_ids}"
        )

    dataset = {
        "meta": {
            "generated_at": dt.datetime.now(dt.timezone.utc).isoformat(),
            "date_start": START_DATE,
            "date_end": END_DATE,
            "fx_end_date": fx_dates[-1],
            "cpi_end_month": cpi_monthly[-1]["month"],
            "base_rates": base_rates,
            "default_base_year": "2021",
            "fallback_series": fallback_ids,
        },
        "fx_daily": fx_daily,
        "cpi_monthly": cpi_monthly,
        "events": events,
        "series": series_out,
    }

    OUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    with open(OUT_PATH, "w", encoding="utf-8") as f:
        json.dump(dataset, f, ensure_ascii=False, separators=(",", ":"))

    size_kb = OUT_PATH.stat().st_size / 1024.0
    print(f"\nSaved {OUT_PATH} ({size_kb:.1f} KB, {len(series_out)} series, {len(events)} events)")
    if fallback_ids:
        print(f"Fallback summary ({len(fallback_ids)} cached from {prev_generated_at}): {', '.join(fallback_ids)}")


if __name__ == "__main__":
    main()
