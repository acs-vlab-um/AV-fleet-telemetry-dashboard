# MQTT

Eclipse Mosquitto brokers the telemetry and command flow.

## Development broker

- Endpoint: `127.0.0.1:1883`
- Configuration: `infrastructure/mosquitto/development/mosquitto.conf`

## Secure broker

- Endpoint: `127.0.0.1:8883`
- Configuration: `infrastructure/mosquitto/secure/mosquitto.conf`
- Authentication: environment-provided local username and password

## Topics

- `vehicles/{code}/telemetry`: vehicle telemetry
- `vehicles/{code}/status`: vehicle status
- `vehicles/{code}/commands`: vehicle commands
- `fleet/simulator/commands`: simulator commands
- `fleet/simulator/status`: simulator status

The API validates payload structure, vehicle identity, timestamps, and duplicate samples before persistence.
