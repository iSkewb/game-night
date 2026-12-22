#!/bin/bash
# Strategy league: each strategy plays alone against a field of 'field' bots (balanced, all defenders, mixed traps).
# usage: league.sh '<extra json, e.g. "TW":{"salt":{"cost":30}}>' players games
X="$1"; NP=${2:-4}; G=${3:-300}; D=$(dirname "$0")
ALL='["gnome","spr","hive","fly","hose","pepper","scare"]'
b(){ echo "\"$1\":{\"send\":${2:-0.3},\"pay\":\"${3:-mix}\",\"comp\":${4:-0},\"kinds\":${5:-$ALL},\"traps\":${6:-[\"mouse\",\"mud\",\"salt\"]},\"trapEvery\":${7:-3}${8:+,$8}}"; }
BOTS="$(b field),$(b gnome 0.3 mix 0 '["gnome"]'),$(b sprink 0.3 mix 0 '["spr"]'),$(b hive 0.3 mix 0 '["hive"]'),$(b flytrap 0.3 mix 0 '["fly"]'),$(b hose 0.3 mix 0 '["hose"]'),$(b pepper 0.3 mix 0 '["pepper"]'),$(b scare 0.3 mix 0 '["gnome","scare"]'),$(b compost 0.3 mix 2),\
$(b mouse 0.3 mix 0 "$ALL" '["mouse"]' 2),$(b mud 0.3 mix 0 "$ALL" '["mud"]' 2),$(b salt 0.3 mix 0 "$ALL" '["salt"]' 2),$(b notrap 0.3 mix 0 "$ALL" '["mud"]' 99),\
$(b turtle 0),$(b send15 0.15),$(b send50 0.5),$(b send80 0.8),$(b raid 0.3 raid),$(b smug 0.3 smug),\
$(b ants 0.4 mix 0 "$ALL" '' 3 '"pests":["ant"]'),$(b bunnies 0.4 mix 0 "$ALL" '' 3 '"pests":["bun"]'),$(b snails 0.4 mix 0 "$ALL" '' 3 '"pests":["snail"]'),$(b beetles 0.4 mix 0 "$ALL" '' 3 '"pests":["beetle","ant"]'),$(b moles 0.4 mix 0 "$ALL" '' 3 '"pests":["mole","ant"]'),$(b crows 0.4 mix 0 "$ALL" '' 3 '"pests":["crow","ant"]'),$(b queens 0.4 mix 0 "$ALL" '' 3 '"pests":["queen","ant"]'),$(b dillos 0.4 mix 0 "$ALL" '' 3 '"pests":["dillo","ant"]'),$(b giants 0.4 mix 0 "$ALL" '' 3 '"pests":["giant","bun"]')"
GRPS=('"field","gnome","sprink","hive","flytrap","hose"' '"pepper","scare","compost","mouse","mud","salt"' '"notrap","turtle","send15","send50","send80","raid"' '"smug","ants","bunnies","snails","beetles","moles","crows","queens","dillos","giants"')
[ -n "$LG" ] && IFS=";" read -ra GRPS <<< "$LG"
i=0;for g in "${GRPS[@]}"; do i=$((i+1)); node $D/sim.js $G $NP "{\"BOTS\":{$BOTS},\"vs\":{\"field\":\"field\",\"test\":[$g]},\"seed\":$((i*7919))${X:+,$X}}" > /tmp/league$i.txt & done; wait
cat /tmp/league?.txt
