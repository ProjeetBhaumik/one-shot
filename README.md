# One Shot

One Shot is a local prototype for finding, copying and publishing reusable AI prompts.

## Run locally

From this directory, run:

```sh
python3 -m http.server 8000 --bind 127.0.0.1
```

Open [One Shot](http://127.0.0.1:8000) in a modern browser. The localhost server loads the JavaScript modules and provides the secure context required by the Clipboard API. No packages, build step or service credentials are required.

## Architecture

- `index.html` defines the library, reusable Shot card template and native dialogs for detail and publishing.
- `style.css` contains the responsive layout and visual identity.
- `seed.js` contains the single built-in Shot and its full original prompt.
- `app.js` handles rendering, search, clipboard access and local persistence. A Shot has five string fields: `id`, `title`, `description`, `category` and `content`. Published Shots receive UUIDs and are stored as a JSON array under the versioned `one-shot.shots.v1` key.

Search matches each query term, case-insensitively, across the title, description, category and prompt. Users can combine search with a category filter. If clipboard access is blocked, the app selects the full text for manual copying.

## Limits and next milestone

Published Shots belong to the browser profile and origin where they were created. They persist on refresh. Other users and devices cannot see them, and clearing site data removes them. The built-in Shot comes from the application files.

The next milestone is a small shared Shot store with a publish endpoint, public read access and stable detail URLs. The current model can carry forward while persistence moves from the browser to the server.
