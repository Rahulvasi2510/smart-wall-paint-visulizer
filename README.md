# Huehouse — Smart Wall Paint Visualizer

A web-based room paint visualizer built with Angular, Express, and MongoDB. Upload a room photo, brush over wall areas, try paint shades and opacity levels, compare the original with the preview, and save or download the result.

## Features

- Upload JPG, PNG, or WebP room images up to 10 MB.
- Paint and erase wall selections with an adjustable brush.
- Preview a paint shade with adjustable intensity and compare before/after.
- Undo strokes, clear a selection, and download the result as PNG.
- Save, reopen, and remove designs; the full preview image is kept in browser storage.
- Manage the paint palette from the palette manager.
- Register and sign in; password hashes are stored by the API, and signed sessions use expiring JWTs.
- Admin-only palette changes and user-owned project metadata.
- Express REST API for paint colors and project metadata.
- MongoDB persistence when configured; API uses clearly reported temporary in-memory data without MongoDB.
- Responsive layout for desktop, tablet, and mobile.

## Requirements

- Node.js 20.19+ and npm 10+
- MongoDB 7+ for persistent API data (optional for local UI use)

## Run locally

1. Install packages:

   ```sh
   npm install
   ```

2. Start the API and Angular together:

   ```sh
   npm start
   ```

   Angular starts at `http://localhost:4200`, and the API starts at `http://localhost:3000`. To persist accounts, palette, and project metadata, create a `.env` file based on `.env.example` and set `MONGODB_URI`, `JWT_SECRET`, `ADMIN_EMAIL`, and `ADMIN_PASSWORD`. Set the administrator password to at least 12 characters. The configured administrator is created on first startup; ordinary registrations receive the user role.

   To run either service separately, use `npm run client` or `npm run server`.

3. Open `http://localhost:4200`.

The Angular development server proxies `/api` requests to Express. Without MongoDB, the editor still works, saved room images and palette customizations remain in the browser, and API records are temporary until the server restarts.

## Configuration

Copy `.env.example` to `.env` and set a MongoDB connection string for durable API records. Set a long, random `JWT_SECRET` and administrator credentials; do not commit credentials. The API requires authentication for project records and administrator authorization for palette changes. In production, serve the Angular build and route `/api` to the Express server over HTTPS; configure `CLIENT_ORIGIN` to the deployed frontend origin.

## API

| Method | Endpoint | Purpose |
| --- | --- | --- |
| GET | `/api/health` | API and database status |
| POST | `/api/auth/register` | Register a user (`name`, `email`, `password`) |
| POST | `/api/auth/login` | Sign in (`email`, `password`) |
| GET | `/api/auth/me` | Read the signed-in account (Bearer token) |
| GET | `/api/colors` | List palette colors |
| POST | `/api/colors` | Add a color (admin Bearer token; `name`, `hex`, optional `family`) |
| DELETE | `/api/colors/:id` | Remove a palette color (admin Bearer token) |
| GET | `/api/projects` | List the signed-in user's project metadata |
| POST | `/api/projects` | Save project metadata (Bearer token; `name`, `colorName`, `colorHex`, `imageName`) |
| DELETE | `/api/projects/:id` | Remove owned project metadata (Bearer token) |

The project API stores metadata only. Room photos and rendered previews are stored in the user's browser, not uploaded to the server.

## Build and tests

```sh
npm run build
npm test -- --watch=false
```

Uploaded images are processed in the browser. Results are visual approximations and can vary with display calibration, wall texture, and lighting.
