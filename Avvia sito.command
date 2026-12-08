#!/bin/bash
cd "$(dirname "$0")" || exit 1
PORT=8765
echo "Sito avviato su http://localhost:$PORT  (chiudi questa finestra per fermarlo)"
(sleep 1; open "http://localhost:$PORT/") &
node server.mjs
