#!/usr/bin/env bash
# Contact sheet of a finished video: sheet.sh <video> <out.jpg> <frames per second> <columns> <width>
"${FFMPEG_PATH:-ffmpeg}" -hide_banner -v error -y -i "$1" -vf "fps=$3,scale=$5:-2,tile=$4x$6:padding=6" -frames:v 1 -q:v 3 "$2"
