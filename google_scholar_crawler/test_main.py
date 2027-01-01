import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

from main import collect, fetch_page, publish_files


def page(key="one", count="7", *, start=1, more=False):
    metrics = "".join(f'<td class="gsc_rsb_std">{n}</td>' for n in ("1,341", 1340, 15, 15, 19, 19))
    target = "/scholar?cites=123,456" if count else ""
    return f"""
    <div id="gsc_prf_in">Example Author</div>
    <table id="gsc_rsb_st"><tr>{metrics}</tr></table>
    <span id="gsc_a_nn">Articles {start}–{start}</span>
    <table><tbody id="gsc_a_b"><tr class="gsc_a_tr">
      <td><a class="gsc_a_at" href="/citations?citation_for_view=user%3A{key}">Example</a></td>
      <td><a class="gsc_a_ac" href="{target}">{count}</a></td>
    </tr></tbody></table>
    <button id="gsc_bpf_more" {" " if more else "disabled"}>More</button>
    """


class ScholarTests(unittest.TestCase):
    def test_pagination_and_output(self):
        def fetch(user, offset):
            self.assertEqual(user, "user")
            return {0: page(more=True), 1: page("two", "", start=2)}[offset]

        author = collect("user", fetch)
        self.assertEqual(author["citedby"], 1341)
        self.assertEqual(author["publications"]["user:one"]["num_citations"], 7)
        self.assertEqual(author["publications"]["user:one"]["cites_id"], ["123", "456"])
        self.assertEqual(author["publications"]["user:two"]["num_citations"], 0)
        with TemporaryDirectory() as folder:
            publish_files(author, Path(folder))
            full = json.loads((Path(folder) / "gs_data.json").read_text())
            badge = json.loads((Path(folder) / "gs_data_shieldsio.json").read_text())
            self.assertEqual(full, author)
            self.assertEqual(badge, {
                "schemaVersion": 1, "label": "citations", "message": "1341",
                "updated_at": full["updated"],
            })

    def test_reject_invalid_or_partial_response(self):
        for body in (
            "<title>Verification required</title>",
            page().replace("user%3A", "other%3A"),
            page().replace("1–1", "1–2"),
            page().replace("gsc_bpf_more", "missing"),
            page().replace("gsc_a_ac", "missing"),
            page().replace("1,341", "N/A"),
            page(count="?"),
        ):
            with self.subTest(body=body), self.assertRaises(ValueError):
                collect("user", lambda *_: body)

    def test_repeated_paper_and_interrupted_pagination(self):
        for second in (page(start=2), "<html>unavailable</html>"):
            with self.assertRaises(ValueError):
                collect("user", lambda _, offset: second if offset else page(more=True))

    @patch("main.time.sleep")
    @patch("main.urlopen", side_effect=TimeoutError)
    def test_timeouts_are_bounded(self, request, sleep):
        with self.assertRaises(TimeoutError):
            fetch_page("user", 0)
        self.assertEqual(request.call_count, 3)
        self.assertEqual(sleep.call_count, 2)
        self.assertEqual(request.call_args.kwargs["timeout"], 20)
