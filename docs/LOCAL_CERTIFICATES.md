# Local Certificates

Run `npm run certs:generate` after setting the secure MQTT username and password.

Generated artifacts include:

- local certificate authority;
- API certificate and key;
- dashboard certificate and key;
- Mosquitto configuration materials.

The generated directory is `.runtime/secure/certs/` and is excluded from Git. For browser access, trust the generated CA or allow a temporary local exception according to your security policy.
