"""Unit tests for ETL fallback recovery and host-level fail-fast caching."""

import unittest
from unittest.mock import patch
import requests

import etl.fetch_data as fd


class TestFetchFallback(unittest.TestCase):
    def setUp(self) -> None:
        fd._HTTP_CACHE.clear()
        fd._FAILED_HOSTS.clear()

    def tearDown(self) -> None:
        fd._HTTP_CACHE.clear()
        fd._FAILED_HOSTS.clear()

    def test_extract_native_points_and_rebuild_gaps(self) -> None:
        fx_dates = ["2024-01-01", "2024-02-01", "2024-04-01", "2024-05-01"]
        fx_map = {
            "2024-01-01": (38.0, 41.0),
            "2024-02-01": (38.0, 41.0),
            "2024-04-01": (39.0, 42.0),
            "2024-05-01": (40.0, 43.0),
        }

        for currency, col_idx in (("USD", 1), ("EUR", 2), ("UAH", 3)):
            raw = [
                ("2024-01-01", 200.0),
                ("2024-04-01", 220.0),
                ("2024-05-01", 230.0),
            ]
            pts, n_valid, n_gaps = fd.build_series_points(
                raw, currency, "monthly", fx_dates, fx_map
            )
            cached = {"points": pts}
            recovered = fd.extract_native_points(cached, currency)
            self.assertEqual(len(recovered), 3)
            self.assertEqual(
                [round(v, 2) for _, v in recovered],
                [round(p[col_idx], 2) for p in pts if p[1] is not None],
            )
            rebuilt_pts, rebuilt_valid, rebuilt_gaps = fd.build_series_points(
                recovered, currency, "monthly", fx_dates, fx_map
            )
            self.assertEqual(rebuilt_valid, n_valid)
            self.assertEqual(rebuilt_gaps, n_gaps)
            self.assertEqual(
                [p[0] for p in rebuilt_pts if p[1] is None],
                [p[0] for p in pts if p[1] is None],
            )

    def test_cached_get_host_fail_fast(self) -> None:
        url1 = "https://ec.europa.eu/agrifood/api/cereal/prices?memberStateCodes=PL"
        url2 = "https://ec.europa.eu/agrifood/api/oilseeds/prices?products=Rapeseed"

        with patch.object(
            fd, "get_json_with_retry", side_effect=requests.exceptions.ReadTimeout("timeout")
        ) as mock_get:
            with self.assertRaises(requests.exceptions.ReadTimeout):
                fd._cached_get(url1)
            self.assertEqual(mock_get.call_count, 1)
            self.assertIn("ec.europa.eu", fd._FAILED_HOSTS)

            with self.assertRaises(RuntimeError) as ctx:
                fd._cached_get(url2)
            self.assertIn("Skipping unreachable host ec.europa.eu", str(ctx.exception))
            self.assertEqual(mock_get.call_count, 1)


if __name__ == "__main__":
    unittest.main()
