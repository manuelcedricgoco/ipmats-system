/**
 * The API runs on Philippine time (2026-12-02 review). Photo EXIF capture times carry no time zone and are read in
 * the process's zone: on a UTC host (Docker, Render) a photo taken at 06:30 was stored as 06:30Z, 8 hours late, and
 * could fall on the wrong day for the "before NTP" and date-mismatch checks. Imported first by server.js.
 */
process.env.TZ = 'Asia/Manila';
