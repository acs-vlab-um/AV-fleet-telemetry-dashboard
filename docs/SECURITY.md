# Secure Local Mode

The secure setup adds HTTPS for the API and dashboard and MQTTS with local certificate authentication.

## Start

```bash
export SMTF_MQTT_SECURE_USERNAME=smtf_local_user
export SMTF_MQTT_SECURE_PASSWORD='choose-a-local-password'
npm run setup:secure
npm run demo:secure
```

Generated files remain under `.runtime/secure/certs/`. Import or trust the local CA for your browser and command-line client when needed.

Endpoints:

- Dashboard: https://127.0.0.1:5443
- API: https://127.0.0.1:3443
- Swagger: https://127.0.0.1:3443/documentation
- MQTTS: 127.0.0.1:8883

Never commit generated certificates, private keys, passwords, or `.env` files. This setup is intended for local development only.
