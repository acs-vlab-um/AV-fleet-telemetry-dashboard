# Project Status

This repository is a functional student/research-style demonstration of a fleet telemetry platform. It includes:

- REST and OpenAPI documentation;
- PostgreSQL persistence and migrations;
- MQTT telemetry and command flow;
- SSE live updates;
- alert generation and acknowledgement;
- a Svelte dashboard;
- a simulation application;
- development, demo, Docker, and secure local configurations.

The project is intended for local and educational use. Before production deployment, perform threat modeling, use managed secrets, configure a production database, restrict MQTT and API network access, add authentication and authorization, and harden TLS and container settings.
