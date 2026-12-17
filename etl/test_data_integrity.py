"""Data integrity tests for public/data/agro_dataset.json."""

import bisect
import json
import re
import unittest
from pathlib import Path

DATASET_PATH = Path(__file__).resolve().parent.parent / "public" / "data" / "agro_dataset.json"

MANDATORY_CROP_GROUPS = {"wheat", "rye", "corn", "potatoes", "soybeans", "rapeseed"}
ADDITIONAL_CROP_GROUPS = {"barley", "oats", "sunflower", "sunflower_oil", "sugar", "vegetables", "flour"}

# Realistic per-tonne USD sanity bounds across 2019-2026 (catches kg/t or bushel conversion bugs)
USD_TONNE_BOUNDS = {
    "wheat": (70, 650),
    "rye": (70, 550),
    "corn": (70, 600),
    "barley": (70, 550),
    "oats": (70, 750),
    "rapeseed": (220, 1400),
    "soybeans": (220, 1200),
    "sunflower": (200, 1300),
    "sunflower_oil": (550, 3500),
    "potatoes": (80, 1500),
    "vegetables": (70, 2800),
    "sugar": (180, 1600),
    "flour": (150, 900),
}


class TestAgroDatasetIntegrity(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        with open(DATASET_PATH, "r", encoding="utf-8") as f:
            cls.data = json.load(f)
        cls.fx_dates = [r[0] for r in cls.data["fx_daily"]]
        cls.fx_map = {r[0]: (r[1], r[2]) for r in cls.data["fx_daily"]}

    def lookup_fx(self, date_iso: str) -> tuple[float, float]:
        if date_iso in self.fx_map:
            return self.fx_map[date_iso]
        idx = bisect.bisect_right(self.fx_dates, date_iso) - 1
        return self.fx_map[self.fx_dates[max(0, idx)]]

    def test_nbu_fx_coverage_and_milestones(self) -> None:
        fx = self.data["fx_daily"]
        self.assertGreaterEqual(len(fx), 2800)
        self.assertEqual(fx[0][0], "2019-01-01")
        self.assertGreaterEqual(fx[-1][0], "2026-12-16")
        self.assertEqual(fx[-1][0], self.data["meta"]["fx_end_date"])

        avg_2021 = self.data["meta"]["base_rates"]["2021"]["usd_uah"]
        self.assertGreater(avg_2021, 27.0)
        self.assertLess(avg_2021, 27.6)

        # Known official NBU milestone rates
        self.assertAlmostEqual(self.fx_map["2022-02-24"][0], 29.2549, places=3)
        self.assertAlmostEqual(self.fx_map["2022-07-21"][0], 36.5686, places=3)

    def test_ukraine_cpi_coverage(self) -> None:
        cpi = self.data["cpi_monthly"]
        self.assertGreaterEqual(len(cpi), 90)
        self.assertEqual(cpi[0]["month"], "2019-01")
        vals_2021 = [c["index_2021"] for c in cpi if c["month"].startswith("2021-")]
        self.assertEqual(len(vals_2021), 12)
        self.assertAlmostEqual(sum(vals_2021) / 12.0, 100.0, delta=0.1)

    def test_mandatory_and_extended_crops_present(self) -> None:
        groups = {s["crop_group"] for s in self.data["series"]}
        self.assertTrue(MANDATORY_CROP_GROUPS.issubset(groups), f"Missing mandatory: {MANDATORY_CROP_GROUPS - groups}")
        self.assertTrue(ADDITIONAL_CROP_GROUPS.issubset(groups), f"Missing extra: {ADDITIONAL_CROP_GROUPS - groups}")

    def test_series_metadata_math_and_bounds(self) -> None:
        for s in self.data["series"]:
            self.assertTrue(s["source_name"])
            self.assertTrue(s["source_url"].startswith("https://"))
            self.assertTrue(s["basis"])
            self.assertGreaterEqual(s["point_count"], 50, f"Too few points for {s['id']}")
            self.assertRegex(s["coverage_start"], r"^\d{4}-\d{2}-\d{2}$")
            self.assertRegex(s["coverage_end"], r"^\d{4}-\d{2}-\d{2}$")

            lo, hi = USD_TONNE_BOUNDS[s["crop_group"]]
            prev_d = ""
            for d, usd, eur, uah in s["points"]:
                self.assertGreater(d, prev_d, f"Out-of-order or duplicate date in {s['id']}: {d}")
                prev_d = d
                if usd is None:
                    self.assertIsNone(eur)
                    self.assertIsNone(uah)
                    continue

                fx_usd, fx_eur = self.lookup_fx(d)
                rel_uah = abs(uah - usd * fx_usd) / max(uah, 1.0)
                rel_eur = abs(eur - uah / fx_eur) / max(eur, 1.0)
                self.assertLess(rel_uah, 0.005, f"UAH FX mismatch in {s['id']} on {d}")
                self.assertLess(rel_eur, 0.005, f"EUR FX mismatch in {s['id']} on {d}")
                self.assertGreaterEqual(usd, lo, f"USD too low in {s['id']} on {d}: {usd}")
                self.assertLessEqual(usd, hi, f"USD too high in {s['id']} on {d}: {usd}")

    def test_events_catalog_valid(self) -> None:
        events = self.data["events"]
        self.assertGreaterEqual(len(events), 15)
        valid_cats = {"war_logistics", "trade_policy", "fx_macro", "weather_harvest"}
        for ev in events:
            self.assertTrue(re.match(r"^\d{4}-\d{2}-\d{2}$", ev["date"]))
            self.assertGreaterEqual(ev["date"], "2019-01-01")
            self.assertLessEqual(ev["date"], self.data["meta"]["fx_end_date"])
            self.assertIn(ev["category"], valid_cats)
            self.assertTrue(ev["title_uk"])
            self.assertTrue(ev["impact_uk"])

    def test_gap_regression_rules(self) -> None:
        by_id = {s["id"]: s for s in self.data["series"]}

        # Mixed-cadence FAO series (monthly in 2019-2021, weekly from 2022) must NOT emit false nulls in 2019-2021
        for sid in ("wheat_ua_exw", "wheat_flour_ua_exw"):
            prewar = [p for p in by_id[sid]["points"] if p[0] <= "2021-12-31"]
            non_null = [p for p in prewar if p[1] is not None]
            nulls = [p for p in prewar if p[1] is None]
            self.assertGreaterEqual(len(non_null), 35, f"Missing 2019-2021 points in {sid}")
            self.assertEqual(len(nulls), 0, f"Unexpected null gaps in 2019-2021 for {sid}")

        # Missing July 2021 in sunflower_seed_eu must have an explicit null gap marker
        sf_eu = by_id["sunflower_seed_eu"]
        self.assertGreaterEqual(sf_eu["gap_count"], 1)
        sf_2021_nulls = [p for p in sf_eu["points"] if p[1] is None and "2021-06-01" < p[0] < "2021-08-01"]
        self.assertEqual(len(sf_2021_nulls), 1)


if __name__ == "__main__":
    unittest.main()
