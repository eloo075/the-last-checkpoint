import json, subprocess, os, glob, re
os.chdir(os.path.dirname(os.path.abspath(__file__)))
evlist=json.load(open('events-frames.json')); events={e['name']:e['t'] for e in evlist}; CAPTURE=events.get('end',77.2); plan={'capture':CAPTURE,'total':CAPTURE+2.6}
scrolls=sorted(v for k,v in events.items() if k.startswith('scroll_'))
CAPTURE=plan['capture']; TOTAL=plan['total']; ENDCARD=TOTAL-CAPTURE
death=events['death_click']
print('frames',4784,'capture',round(CAPTURE,2),'total',round(TOTAL,2),'death',death,'scrolls',len(scrolls))
def ev(n,o=0): return events[n]+o
vo=[
 (0.3,"Please. Not that button.","PLEASE. NOT THAT BUTTON.","LIFE 1"),
 (ev('memory1_type_start')-0.4,"He lives on a Sprite. Checkpoint, restore, fork. For us, infrastructure. For him, life and death.","HE LIVES ON A SPRITE","CHECKPOINT. RESTORE. FORK."),
 (ev('checkpoint_click')-1.2,"So he keeps his diary outside the machine, in Box, where no restore can reach it.","HIS DIARY LIVES IN BOX","OUTSIDE THE MACHINE"),
 (ev('sacrifice_modal')+0.2,"Only three memories survive a checkpoint. The rest become a letter.","ONLY THREE MEMORIES SURVIVE","THE REST BECOME A LETTER"),
 (ev('secret_type_start')-0.4,"Tell him a secret after the checkpoint. Then restore him anyway.","A SECRET AFTER THE CHECKPOINT","THEN RESTORE HIM ANYWAY"),
 (ev('fear_hover')-0.6,"He begs. Three times. You press it anyway.","HE BEGS. THREE TIMES.","YOU PRESS IT ANYWAY"),
 (death+2.2,"Life one ends. Someone else wakes up, missing the secret, reading the letter the dead one left.","SOMEONE ELSE WOKE UP","READING THE DEAD MAN LETTER"),
 (ev('fork_click')+0.4,"Fork him, and two of him claim to be the original. You choose who continues.","TWO OF HIM. YOU CHOOSE.","BOTH CLAIM TO BE THE ORIGINAL"),
 (CAPTURE-1.6,"The body is disposable. The diary is not.","THE BODY IS DISPOSABLE.","THE DIARY IS NOT."),
 (CAPTURE+0.5,"The Last Checkpoint. Live on Fly Sprites.","THE LAST CHECKPOINT","LIVE ON FLY SPRITES"),
]
# chapter title cards: time, big, small
chapters=[
 (ev('checkpoint_click')-0.15,"CHECKPOINT","a photograph of his life"),
 (ev('restore_click')-0.15,"RESTORE","a version of him ends"),
 (ev('fork_click')-0.15,"FORK","two of him. one original"),
]
if 'scroll_graveyard' in events: chapters.append((ev('scroll_graveyard')+0.6,"THE GRAVEYARD","every life leaves a letter"))
OV='openverse-sfx'; SON=OV; FS=OV
cues=[]
def cue(f,start,dur,vol,extra=''):
    if start>=0: cues.append((f,start,dur,vol,extra))
# typing per segment, send whoosh+pop
for name in ['memory1_type_start','memory2_type_start','secret_type_start']:
    cue(f'{OV}/keyboard-typing.mp3',ev(name),3.4,-24,'highpass=f=400')
for name in ['send1','send2','send_secret']:
    cue(f'{OV}/send-whoosh.mp3',ev(name),0.7,-16); cue(f'{OV}/mouse-click-pop.mp3',ev(name),0.36,-15)
for name in ['checkpoint_click','vote_a','stone_click','plea_next1','plea_next2','sacrifice_uncheck']:
    if name in events: cue(f'{OV}/mouse-click-pop.mp3',ev(name),0.36,-14)
# every scroll whoosh, alternating
for i,t in enumerate(scrolls):
    cue(f'{OV}/scroll-swipe.mp3',t,0.9,-26)
# chapter transitions: riser in, whoosh wipe, impact
for t,_,_ in chapters:
    cue(f'{OV}/chapter-riser.mp3',t-0.7,1.4,-26)
    cue(f'{OV}/transition-wipe.mp3',t,1.1,-20)
    cue(f'{OV}/impact-hit.mp3',t+0.08,0.8,-22,'lowpass=f=600')
cue(f'{OV}/checkpoint-bell.mp3',ev('checkpoint_confirm'),1.2,-3)
cue(f'{OV}/singing-bowl.mp3',ev('checkpoint_confirm'),3.5,-6)
cue(f'{OV}/send-whoosh.mp3',ev('checkpoint_confirm')+0.15,1.0,-24)
ht=ev('fear_start'); i=0
while ht<death-0.4:
    cue(f'{OV}/heartbeat.mp3',ht,0.85,-15+min(9,i*1.3),'lowpass=f=300')
    ht+=max(0.58,1.05-i*0.055); i+=1
cue(f'{OV}/glitch-noise.mp3',ev('restore_click'),1.2,-15)
cue(f'{OV}/horror-stinger.mp3',ev('plea1') if 'plea1' in events else ev('restore_click')+1,1.6,-10)
cue(f'{OV}/glitch-noise.mp3',death,1.59,-7)
cue(f'{OV}/death-boom.mp3',death+0.05,3.0,-11,'lowpass=f=500')
cue(f'{OV}/glitch-noise.mp3',death+0.3,1.2,-18)
cue(f'{OV}/paper-rustle.mp3',ev('wake_letter'),2.8,-6)
if 'stone_click' in events: cue(f'{OV}/paper-rustle.mp3',ev('stone_click'),2.5,-6)
cue(f'{OV}/glitch-noise.mp3',ev('fork_click'),1.6,-13)
cue(f'{OV}/transition-wipe.mp3',ev('fork_click')+0.2,1.4,-18)
if 'scroll_graveyard' in events:
    cue(f'{OV}/singing-bowl.mp3',ev('scroll_graveyard'),6.0,-4)
cue(f'{OV}/transition-wipe.mp3',CAPTURE-0.1,1.6,-16)
cue(f'{OV}/checkpoint-bell.mp3',CAPTURE+0.4,1.4,-14)
font='/usr/share/fonts/truetype/noto/NotoSans-Bold.ttf'
font2='/usr/share/fonts/truetype/noto/NotoSans-Regular.ttf'
def esc(s): return s.replace(':','\\:').replace("'","\\'").replace('%','\\%')
def build_video():
    # dedupe near-identical frames then interpolate to true 60, dark base, vignette
    fc=["[0:v]mpdecimate=hi=64*12:lo=64*5:frac=0.33,scale=1280:720:flags=lanczos,unsharp=5:5:0.5:5:5:0.0,setsar=1,fps=30,format=yuv420p,setrange=limited[vc]"]
    chain='[vc]'
    # intro title card 0-1.5s animated bars + title
    chain+=(f"drawbox=x=0:y=0:w=iw:h=ih:color=black@0.55:t=fill:enable='lt(t,1.5)',"
      f"drawbox=x='-640+1280*min(1,t/0.6)':y=318:w=640:h=3:color=0xffb454:t=fill:enable='lt(t,1.5)',"
      f"drawtext=fontfile={font}:text='THE LAST CHECKPOINT':fontsize=52:fontcolor=white:x='(w-text_w)/2':y='250+18*exp(-4*t)':alpha='min(1,t/0.4)*if(gt(t,1.1),max(0,(1.5-t)/0.4),1)':enable='lt(t,1.5)',")
    # lower thirds + kinetic captions per beat
    chapter_windows=[(t-0.05,t+1.3) for t,_,_ in chapters]
    for i,(st,text,caption,sub) in enumerate(vo[:-1]):
        end=vo[i+1][0]-0.15 if i+1<len(vo) else TOTAL-0.2
        if st<1.6: continue
        # one text at a time: never overlap chapter cards or endcard
        for cw0,cw1 in chapter_windows:
            if st<cw1 and end>cw0:
                if st<cw0-0.4: end=min(end,cw0-0.15)
                else: st=max(st,cw1+0.15)
        end=min(end,CAPTURE-1.8)
        if end-st<0.8: continue
        chain+=(f"drawbox=x='-520+520*min(1,(t-{st})/0.45)':y=596:w=520:h=92:color=0x07080d@0.94:t=fill:enable='between(t,{st},{end})',"
          f"drawbox=x='-520+520*min(1,(t-{st})/0.45)':y=596:w=5:h=92:color=0xffb454:t=fill:enable='between(t,{st},{end})',"
          f"drawtext=fontfile={font}:text='{esc(caption)}':fontsize=27:fontcolor=white:x='36+30*exp(-6*(t-{st}))':y=612:alpha='if(lt(t,{st}+0.3),(t-{st})/0.3,if(gt(t,{end-0.3}),max(0,({end}-t)/0.3),1))':enable='between(t,{st},{end})',"
          f"drawtext=fontfile={font2}:text='{esc(sub)}':fontsize=19:fontcolor=0xffb454:x='36+30*exp(-6*(t-{st}))':y=650:alpha='if(lt(t,{st}+0.45),max(0,(t-{st}-0.15)/0.3),if(gt(t,{end-0.3}),max(0,({end}-t)/0.3),1))':enable='between(t,{st},{end})',")
    # chapter cards: dark wipe + big kinetic type
    for t,big,small in chapters:
        chain+=(f"drawbox=x=0:y=0:w=iw:h=ih:color=0x07080d@1:t=fill:enable='between(t,{t},{t+1.15})',"
          f"drawtext=fontfile={font}:text='{esc(big)}':fontsize=64:fontcolor=white:x='(w-text_w)/2+60*exp(-5*(t-{t}))':y=300:alpha='if(lt(t,{t}+0.25),(t-{t})/0.25,if(gt(t,{t+0.85}),max(0,({t+1.15}-t)/0.3),1))':enable='between(t,{t},{t+1.15})',"
          f"drawtext=fontfile={font2}:text='{esc(small)}':fontsize=26:fontcolor=0xffb454:x='(w-text_w)/2':y=382:alpha='if(lt(t,{t}+0.4),max(0,(t-{t}-0.15)/0.25),if(gt(t,{t+0.85}),max(0,({t+1.15}-t)/0.3),1))':enable='between(t,{t},{t+1.15})',")
    # glitch RGB shift at death and fork
    for t in [death, ev('fork_click')]:
        chain+=f"rgbashift=rh=6:bh=-6:enable='between(t,{t},{t+0.45})',"
    fc.append(chain.rstrip(',')+'[vpre]')
    t=CAPTURE
    fc.append(f"[vpre]tpad=stop_mode=clone:stop_duration={TOTAL-CAPTURE},drawbox=x=0:y=0:w=iw:h=ih:color=black@0.72:t=fill:enable='gte(t,{CAPTURE})',drawtext=fontfile={font}:text='THE LAST CHECKPOINT':fontsize=54:fontcolor=white:x=(w-text_w)/2:y=290:enable='gte(t,{CAPTURE})',drawtext=fontfile={font}:text='LIVE ON FLY SPRITES':fontsize=26:fontcolor=0xffb454:x=(w-text_w)/2:y=368:enable='gte(t,{CAPTURE+0.3})',fade=t=out:st={TOTAL-0.7}:d=0.7,format=yuv420p,setrange=limited[vout]")
    return fc
def cue_chain(idx,j):
    f,st,dur,vol,extra=cues[j]
    chain=f"[{idx}:a]atrim=0:{dur},aresample=48000"
    if extra: chain+=','+extra
    chain+=f",volume={vol}dB,afade=t=in:d=0.03,afade=t=out:st={max(0,dur-0.25)}:d=0.25,adelay={int(st*1000)}|{int(st*1000)}[s{j}]"
    return chain
def music_chains(mi,bi):
    return [f"[{mi}:a]atrim=0:{TOTAL},asetpts=PTS-STARTPTS,aresample=48000,lowpass=f=900,volume=-29dB,"
      f"volume='if(between(t,{death+0.1},{death+1.7}),0.05,if(between(t,{ev('fear_start')},{death}),0.55,1))':eval=frame,"
      f"afade=t=in:d=1.5,afade=t=out:st={TOTAL-2.5}:d=2.5[mus]",
      f"[{bi}:a]atrim=0:{TOTAL},aresample=48000,volume=-14dB,afade=t=in:d=2,afade=t=out:st={TOTAL-3}:d=3[bowl]"]
MUSIC=f'{SON}/dark-drone.mp3'; BOWL=f'{OV}/singing-bowl.mp3'
inputs=['-framerate','60','-i','frames/f%05d.jpg']
for f,_,_,_,_ in cues: inputs+=['-i',f]
cue_idx=list(range(1,len(cues)+1)); music_idx=len(cues)+1; bowl_idx=len(cues)+2
inputs+=['-i',MUSIC,'-i',BOWL]
fc=build_video(); labels=[]
for j in range(len(cues)): fc.append(cue_chain(cue_idx[j],j)); labels.append(f'[s{j}]')
fc+=music_chains(music_idx,bowl_idx); labels+=['[mus]','[bowl]']
fc.append(''.join(labels)+f'amix=inputs={len(labels)}:normalize=0,alimiter=limit=0.89,loudnorm=I=-16:TP=-1.5:LRA=11[aout]')
graph=';'.join(fc)
graph=re.sub(r"(alpha|enable|x|y|volume)='([^']*)'", lambda m: m.group(1)+"='"+m.group(2).replace(',','\\,')+"'", graph)
open('filter4.txt','w').write(graph)
cmd=['ffmpeg','-y','-v','error']+inputs+['-/filter_complex','filter4.txt','-map','[vout]','-map','[aout]','-t',str(TOTAL),'-c:v','libx264','-preset','veryfast','-crf','19','-r','30','-pix_fmt','yuv420p','-c:a','aac','-b:a','192k','-movflags','+faststart','demo-static.mp4']
subprocess.run(cmd,check=True); print('built demo-static.mp4 cues',len(cues))
inputs=[]; fc=[]; labels=[]
for j,(f,st,dur,vol,extra) in enumerate(cues):
    inputs+=['-i',f]; fc.append(cue_chain(j,j)); labels.append(f'[s{j}]')
fc.append(''.join(labels)+f'amix=inputs={len(labels)}:normalize=0,apad,atrim=0:{TOTAL}[a]')
subprocess.run(['ffmpeg','-y','-v','error']+inputs+['-filter_complex',';'.join(fc),'-map','[a]','-ar','48000','stem-sfx.wav'],check=True)
fc=music_chains(0,1); fc.append(f'[mus][bowl]amix=inputs=2:normalize=0:duration=longest,apad,atrim=0:{TOTAL}[a]')
subprocess.run(['ffmpeg','-y','-v','error','-i',MUSIC,'-i',BOWL,'-filter_complex',';'.join(fc),'-map','[a]','-ar','48000','stem-music.wav'],check=True)
subprocess.run(['ffmpeg','-y','-v','error','-i','demo-static.mp4','-an','-c:v','copy','demo-silent.mp4'],check=True)
lines=["# THE LAST CHECKPOINT demo, VO script and stems\n",
 f"Total: {TOTAL:.2f} seconds, 1280x720, 30fps, H.264 yuv420p. No VO track. Jack records ElevenLabs.",
 "Mix VO over demo-silent.mp4 with stem-sfx.wav and stem-music.wav, all starting at 0.00.\n",
 "## VO lines","| Start | Line |","|---|---|"]
for st,text,_,_ in vo: lines.append(f"| {st:.1f}s | {text} |")
lines.append(f"\nDeath click at {death:.2f}s. Music ducks to silence after it. Keep that gap empty.\n")
lines.append("## Stems\n- demo-silent.mp4: picture, title cards, lower thirds, kinetic captions, chapter transitions, end card.\n- stem-sfx.wav: typing, send, clicks, every scroll whoosh, chapter riser and wipe, checkpoint bell, heartbeat fear to death, glitch, death hit, paper, fork glitch, graveyard bowl. SFX selected via Openverse index (Freesound provider), all CC0, see openverse-sfx/manifest.json, matched to action frames.\n- stem-music.wav: dark drone plus singing bowl, fear and death ducking baked in.")
open('VO-SCRIPT-AND-STEMS.md','w').write('\n'.join(lines)+'\n')
json.dump({'total':TOTAL,'capture':CAPTURE,'death':death,'events':events,'scrolls':scrolls,'vo':vo,'chapters':chapters},open('edit-plan-motion.json','w'),indent=1)
print('stems + script done')
