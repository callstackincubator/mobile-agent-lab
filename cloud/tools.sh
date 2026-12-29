#!/usr/bin/env bash
set -eu
mkdir -p /vercel/tools
npm install --prefix /vercel/tools --no-fund --no-audit --ignore-scripts agent-device@0.22.19 >/dev/null
export PATH=/vercel/tools/node_modules/.bin:$PATH
agent-device --version
agent-device plugins add @agent-device/adc@0.22.19 >/dev/null
agent-device plugins add @run-cloud/agent-device@0.2.0-next.5 >/dev/null
