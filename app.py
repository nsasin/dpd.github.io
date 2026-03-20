from flask import Flask, request, jsonify, render_template, send_file
import pandas as pd
import requests
from bs4 import BeautifulSoup
import io
import time
import re
from datetime import datetime
import logging

app = Flask(__name__)
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

DPD_TRACKING_URL = "https://tracktrace.dpd.com.pl/parcelDetails"
HEADERS = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8",
    "Accept-Language": "pl-PL,pl;q=0.9,en-US;q=0.8,en;q=0.7",
    "Accept-Encoding": "gzip, deflate, br",
    "Connection": "keep-alive",
}


def check_dpd_status(tracking_number: str) -> dict:
    """Scrape DPD tracking page for shipment status."""
    tracking_number = str(tracking_number).strip()
    
    if not tracking_number or len(tracking_number) < 5:
        return {
            "tracking_number": tracking_number,
            "status": "Błąd: nieprawidłowy numer",
            "last_update": "-",
            "details": "",
            "error": True,
        }

    try:
        params = {"p_shipmentNumSite": tracking_number, "p_language": "PL"}
        response = requests.get(
            DPD_TRACKING_URL, params=params, headers=HEADERS, timeout=15
        )
        response.raise_for_status()

        soup = BeautifulSoup(response.text, "html.parser")

        # Try to find status in common DPD tracking page elements
        status = _extract_status(soup)
        last_update = _extract_last_update(soup)
        details = _extract_details(soup)

        return {
            "tracking_number": tracking_number,
            "status": status,
            "last_update": last_update,
            "details": details,
            "error": False,
        }

    except requests.exceptions.Timeout:
        return {
            "tracking_number": tracking_number,
            "status": "Błąd: timeout połączenia",
            "last_update": "-",
            "details": "",
            "error": True,
        }
    except requests.exceptions.RequestException as e:
        logger.error(f"Request error for {tracking_number}: {e}")
        return {
            "tracking_number": tracking_number,
            "status": f"Błąd: problem z połączeniem",
            "last_update": "-",
            "details": "",
            "error": True,
        }
    except Exception as e:
        logger.error(f"Unexpected error for {tracking_number}: {e}")
        return {
            "tracking_number": tracking_number,
            "status": "Błąd: nieoczekiwany błąd",
            "last_update": "-",
            "details": "",
            "error": True,
        }


def _extract_status(soup: BeautifulSoup) -> str:
    """Extract current status from DPD tracking page."""
    # Try multiple selectors used by DPD Poland
    selectors = [
        ".shipment-status",
        ".status-label",
        ".parcel-status",
        "[class*='status']",
        ".timeline-item.active .timeline-label",
        ".current-status",
        "h2.status",
        ".statusInfo",
        ".last-event-description",
    ]
    
    for selector in selectors:
        elem = soup.select_one(selector)
        if elem:
            text = elem.get_text(strip=True)
            if text and len(text) > 2:
                return text

    # Fallback: look for text near "status" keyword
    for tag in soup.find_all(["span", "div", "p", "h2", "h3"]):
        text = tag.get_text(strip=True)
        if text and 5 < len(text) < 100:
            lower = text.lower()
            if any(kw in lower for kw in ["doręczono", "dostarczon", "w drodze", "nadano", "magazyn", "odebrano", "zwrot"]):
                return text

    # Check if parcel not found
    page_text = soup.get_text().lower()
    if "nie znaleziono" in page_text or "not found" in page_text or "brak informacji" in page_text:
        return "Brak danych – numer nieznany"

    return "Status niedostępny"


def _extract_last_update(soup: BeautifulSoup) -> str:
    """Extract last update date/time."""
    date_patterns = [
        r"\d{2}\.\d{2}\.\d{4}\s+\d{2}:\d{2}",
        r"\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2}",
        r"\d{2}/\d{2}/\d{4}\s+\d{2}:\d{2}",
    ]
    
    selectors = [".date", ".timestamp", ".event-date", "[class*='date']", "time"]
    
    for selector in selectors:
        elem = soup.select_one(selector)
        if elem:
            text = elem.get_text(strip=True)
            for pattern in date_patterns:
                match = re.search(pattern, text)
                if match:
                    return match.group(0)
            if text and len(text) < 30:
                return text

    # Fallback: search entire page for date pattern
    page_text = soup.get_text()
    for pattern in date_patterns:
        matches = re.findall(pattern, page_text)
        if matches:
            return matches[-1]  # Last occurrence is usually most recent

    return "-"


def _extract_details(soup: BeautifulSoup) -> str:
    """Extract additional event details."""
    selectors = [
        ".event-description",
        ".timeline-description",
        ".shipment-event",
        "[class*='event']",
    ]
    
    for selector in selectors:
        elems = soup.select(selector)
        if elems:
            texts = [e.get_text(strip=True) for e in elems[:3] if e.get_text(strip=True)]
            if texts:
                return " | ".join(texts[:2])
    
    return ""


@app.route("/")
def index():
    return render_template("index.html")


@app.route("/api/check", methods=["POST"])
def check_parcels():
    """Process uploaded Excel file and check all tracking numbers."""
    if "file" not in request.files:
        return jsonify({"error": "Brak pliku"}), 400

    file = request.files["file"]
    if not file.filename.endswith((".xlsx", ".xls")):
        return jsonify({"error": "Nieprawidłowy format pliku. Wymagany .xlsx lub .xls"}), 400

    try:
        df = pd.read_excel(file, header=None)
        tracking_numbers = df.iloc[:, 0].dropna().tolist()
        tracking_numbers = [str(n).strip() for n in tracking_numbers if str(n).strip()]

        if not tracking_numbers:
            return jsonify({"error": "Brak numerów przesyłek w kolumnie A"}), 400

        if len(tracking_numbers) > 500:
            return jsonify({"error": "Zbyt wiele numerów. Maksimum 500 na raz."}), 400

        results = []
        for i, number in enumerate(tracking_numbers):
            logger.info(f"Checking {i+1}/{len(tracking_numbers)}: {number}")
            result = check_dpd_status(number)
            results.append(result)
            # Polite delay to avoid rate limiting
            if i < len(tracking_numbers) - 1:
                time.sleep(0.5)

        return jsonify({"results": results, "total": len(results)})

    except Exception as e:
        logger.error(f"Processing error: {e}")
        return jsonify({"error": f"Błąd przetwarzania pliku: {str(e)}"}), 500


@app.route("/api/export", methods=["POST"])
def export_excel():
    """Export results to Excel file."""
    data = request.json
    if not data or "results" not in data:
        return jsonify({"error": "Brak danych"}), 400

    try:
        rows = []
        for r in data["results"]:
            rows.append({
                "Numer przesyłki": r.get("tracking_number", ""),
                "Status": r.get("status", ""),
                "Ostatnia aktualizacja": r.get("last_update", ""),
                "Szczegóły": r.get("details", ""),
            })

        df = pd.DataFrame(rows)
        output = io.BytesIO()
        
        with pd.ExcelWriter(output, engine="openpyxl") as writer:
            df.to_excel(writer, index=False, sheet_name="Statusy DPD")
            ws = writer.sheets["Statusy DPD"]
            
            # Column widths
            ws.column_dimensions["A"].width = 25
            ws.column_dimensions["B"].width = 40
            ws.column_dimensions["C"].width = 22
            ws.column_dimensions["D"].width = 60

        output.seek(0)
        timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")
        filename = f"dpd_statusy_{timestamp}.xlsx"

        return send_file(
            output,
            mimetype="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            as_attachment=True,
            download_name=filename,
        )

    except Exception as e:
        logger.error(f"Export error: {e}")
        return jsonify({"error": f"Błąd eksportu: {str(e)}"}), 500


if __name__ == "__main__":
    app.run(debug=True, port=5000)
