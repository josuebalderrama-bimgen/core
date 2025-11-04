// config.js
require('dotenv').config();

function requireEnv(name) {
  const v = process.env[name];
  if (!v) throw new Error(`Missing required env var: ${name}`);
  return v;
}

module.exports = {
  APS_CLIENT_ID: requireEnv('APS_CLIENT_ID'),
  APS_CLIENT_SECRET: requireEnv('APS_CLIENT_SECRET'),
  APS_CALLBACK_URL: requireEnv('APS_CALLBACK_URL'),
  SERVER_SESSION_SECRET: requireEnv('SERVER_SESSION_SECRET'),
  PORT: process.env.PORT || 8080
};
