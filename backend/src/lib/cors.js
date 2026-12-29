const DEV_ORIGINS = [
  "http://localhost:5173",
  "http://localhost:5174",
  "http://127.0.0.1:5173",
  "http://127.0.0.1:5174",
];

export const getAllowedOrigins = () => {
  const configured = [process.env.CLIENT_URL, process.env.ALLOWED_ORIGINS]
    .filter(Boolean)
    .flatMap((val) => val.split(","))
    .map((origin) => origin.trim())
    .filter(Boolean);

  if (process.env.NODE_ENV !== "production") {
    return Array.from(new Set([...DEV_ORIGINS, ...configured]));
  }
  return Array.from(new Set(configured));
};

export const corsOriginValidator = (origin, callback) => {
  // Allow same-origin / non-browser requests (no Origin header)
  if (!origin) return callback(null, true);

  const allowed = getAllowedOrigins();
  if (allowed.includes(origin)) {
    return callback(null, true);
  }

  return callback(new Error("Not allowed by CORS"));
};
