# Week 3: Country Explorer 🌍

A dynamic, responsive web app that fetches live data from the free
[REST Countries API](https://restcountries.com) (no API key required).

## Features
- Fetches all countries with `fetch()` and `async/await`
- Live search (debounced), region filter and sorting (name / population)
- Click a country to open a detail view (second API call) with capital, population, area, languages, currencies, timezones and a map link
- Clickable border countries to jump between neighbours
- Favorites saved in `localStorage`, with a favorites-only filter
- Dark / light mode
- Loading spinner, error messages with a retry button, request timeout and empty-state messages
- Fully responsive (mobile, tablet, desktop) and keyboard accessible

## Concepts practised
APIs, JSON, `fetch()`, `async/await`, `try/catch` error handling, DOM manipulation, event handling, Web Storage

## How to run
Open `index.html` in a browser (internet connection required).

## Tech
HTML5, CSS3, JavaScript (ES6+)
