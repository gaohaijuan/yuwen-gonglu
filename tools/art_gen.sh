#!/usr/bin/env bash
# art_gen.sh — 用 Codex 画一张图（Linux 版 art_gen.ps1）
# 用法（在项目根目录）：tools/art_gen.sh <Name> [参考图 ...]
#   提示词：art/prompts/<Name>.prompt.txt（英文）
#   结果：art/raw/<Name>.png（原图，不进仓库）和 art/raw/<Name>.log
#   FORCE=1 已有也重画；CODEX_HOME 不设时用 Orca 当前管理的 Codex 账号
#   作图模型固定为 GPT-6.2-Astra、推理强度 high、标准速度（不开 Fast 档）；ART_MODEL / ART_EFFORT 可临时覆盖
# 一次只画一张；要几张就并行跑几条（同时最多 2 条）。
set -u
name="$1"; shift
root="$(pwd)"
prompt_file="$root/art/prompts/$name.prompt.txt"
out_dir="$root/art/raw"; out_png="$out_dir/$name.png"; log="$out_dir/$name.log"; last="$out_dir/$name.last.txt"
[ -f "$prompt_file" ] || { echo "ART_GEN FAIL no prompt file: $prompt_file"; exit 2; }
mkdir -p "$out_dir"
[ -f "$out_png" ] && [ "${FORCE:-0}" != 1 ] && { echo "ART_GEN SKIP exists: $out_png"; exit 0; }
if [ -z "${CODEX_HOME:-}" ]; then
  acct=$(ls -td /home/dev/.orca-9fc4f2ad/codex-accounts/*/home 2>/dev/null | head -1)
  [ -n "$acct" ] && export CODEX_HOME="$acct"
fi
# GPT-6.2-Astra, high reasoning, standard speed (no service_tier override = no Fast tier)
args=(exec --skip-git-repo-check --sandbox workspace-write -c "model_reasoning_effort=\"${ART_EFFORT:-high}\"" -o "$last")
# ART_MODEL=default: let the account pick its own model (when the usual one is not available to that account)
[ "${ART_MODEL:-}" = default ] || args+=(-m "${ART_MODEL:-gpt-6.2-astra}")
for r in "$@"; do
  f="$r"; [ "${f:0:1}" = / ] || f="$root/$r"
  [ -f "$f" ] || { echo "ART_GEN FAIL no reference image: $f"; exit 2; }
  args+=(--image "$f")
done
# fixed tail: one image, no self-checking or re-drawing
{ cat "$prompt_file"; printf '\n\nGenerate exactly one image (no drafts, no variations). Use your image generation tool. Do not inspect, verify, re-generate or post-process the image afterwards. Reply with only the saved file path.\n'; } > "$out_dir/$name.prompt.tmp"
rm -f "$last"
start=$(date +%s)
codex "${args[@]}" - < "$out_dir/$name.prompt.tmp" > "$log" 2>&1
code=$?
rm -f "$out_dir/$name.prompt.tmp"
png=""
if [ -f "$last" ]; then
  png=$(grep -oE '/[^ "`)<>|]*\.png' "$last" | tail -1)
  [ -f "$png" ] || png=""
fi
if [ -z "$png" ]; then
  sid=$(grep -oE 'session id: *[0-9a-f-]{20,}' "$log" | head -1 | grep -oE '[0-9a-f-]{20,}')
  [ -n "$sid" ] && png=$(ls -t "${CODEX_HOME:-$HOME/.codex}/generated_images/$sid"/*.png 2>/dev/null | head -1)
fi
[ -n "$png" ] || { echo "ART_GEN FAIL no image (codex exit $code), see $log"; tail -3 "$log"; exit 1; }
cp "$png" "$out_png"
dims=$(python3 -c "import struct,sys;d=open(sys.argv[1],'rb').read(24);print('%dx%d'%struct.unpack('>II',d[16:24]))" "$out_png")
echo "ART_GEN OK $out_png $dims $(( $(date +%s) - start ))s"
