FROM node:22-bookworm-slim
COPY --from=ghcr.io/astral-sh/uv:0.9.18 /uv /usr/local/bin/uv
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates git python3 tzdata && rm -rf /var/lib/apt/lists/*
ENV UV_TOOL_DIR=/opt/uv-tools UV_TOOL_BIN_DIR=/usr/local/bin UV_NO_CACHE=1
RUN uv tool install --python /usr/bin/python3 analytics-mcp==0.7.0 && \
    uv tool install --python /usr/bin/python3 git+https://github.com/googleads/google-ads-mcp.git@ebca788d2bd842b4958570b9b95ff665cd10006a
WORKDIR /app
COPY plugin/server/ plugin/server/
COPY skills/ skills/
COPY templates/ templates/
COPY docs/commands.md docs/commands.md
COPY tests/ tests/
COPY schedule.js setup.js doctor.js ./
ENV PPC_CONFIG_DIR=/config PPC_DATA_DIR=/data/state PPC_REPORTS_DIR=/data/reports GOOGLE_APPLICATION_CREDENTIALS=/config/adc.json TZ=Europe/Kyiv
RUN mkdir -p /data && chown node:node /data
USER node
ENTRYPOINT ["node"]
CMD ["--test","tests/*.test.js"]
