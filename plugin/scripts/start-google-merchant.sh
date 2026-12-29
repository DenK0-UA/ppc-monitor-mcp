#!/bin/zsh

set -euo pipefail
source "${0:A:h}/common-google-env.sh"

exec node "${0:A:h:h}/server/gateway.js" merchant node "${0:A:h:h}/server/merchant.js"
