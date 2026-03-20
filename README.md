# DPD Tracker — Atos / Coloplast

Aplikacja webowa do masowego sprawdzania statusów przesyłek DPD na podstawie pliku Excel.

## Struktura projektu

```
dpd-tracker/
├── app.py                  # Backend Flask (scraping + API)
├── requirements.txt        # Zależności Python
├── templates/
│   └── index.html          # Interfejs użytkownika
└── static/
    ├── css/
    │   └── style.css       # Style (Atos/Coloplast design)
    └── js/
        └── app.js          # Logika frontendu
```

## Wymagania

- Python 3.9+
- pip

## Uruchomienie

### 1. Sklonuj / skopiuj projekt

```bash
cd dpd-tracker
```

### 2. Utwórz wirtualne środowisko (zalecane)

```bash
python -m venv venv

# Windows:
venv\Scripts\activate

# macOS / Linux:
source venv/bin/activate
```

### 3. Zainstaluj zależności

```bash
pip install -r requirements.txt
```

### 4. Uruchom aplikację

```bash
python app.py
```

### 5. Otwórz w przeglądarce

```
http://localhost:5000
```

## Użycie

1. Przygotuj plik `.xlsx` z numerami przesyłek DPD w **kolumnie A** (bez nagłówka lub z nagłówkiem — wartości tekstowe/numeryczne).
2. Wgraj plik przeciągając go do strefy drop lub klikając „Wybierz plik".
3. Kliknij **„Sprawdź statusy"** — aplikacja odczyta statusy ze strony DPD.
4. Wyniki pojawią się w tabeli. Możesz filtrować i przeszukiwać wyniki.
5. Kliknij **„Pobierz Excel"** aby pobrać wyniki jako `.xlsx`.

## Uwagi

- Aplikacja używa scrapingu strony `tracktrace.dpd.com.pl` — nie wymaga klucza API.
- Między zapytaniami jest celowe opóźnienie 0,5s, aby uniknąć blokady przez DPD.
- Maksimum **500 przesyłek** na jedno żądanie.
- Czas działania zależy od liczby paczek (~0,5–1 sek. na paczkę).

## Technologie

| Warstwa   | Technologia                        |
|-----------|------------------------------------|
| Backend   | Python 3 + Flask                   |
| Scraping  | requests + BeautifulSoup4          |
| Excel I/O | pandas + openpyxl                  |
| Frontend  | HTML5 + CSS3 + Vanilla JavaScript  |
| Czcionka  | DM Sans + DM Mono (Google Fonts)   |
