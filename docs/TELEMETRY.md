# Telemetry

The simulator publishes JSON telemetry to `vehicles/{code}/telemetry`. The API verifies topic identity and payload shape before storing a sample.

Typical fields include:

- latitude and longitude
- altitude
- speed
- battery level
- odometer
- energy consumption
- timestamp and message identifier

The API:

1. rejects malformed or duplicate payloads;
2. rejects implausible location jumps;
3. records accepted samples;
4. evaluates telemetry alert rules;
5. publishes live events to the dashboard through SSE.
