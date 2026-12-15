# uso: python3 video.py <n> <mp3>  -> aula-NN.mp4 (abertura 2,2 s, parágrafos sincronizados pelas pausas, fecho 4 s)
import json,subprocess,sys,re,os
n=int(sys.argv[1]);mp3=sys.argv[2];A=json.load(open('aulas.json'))[n-1];T=A['txt']
dur=float(subprocess.check_output(['ffprobe','-v','error','-show_entries','format=duration','-of','csv=p=0',mp3]))
log=subprocess.run(['ffmpeg','-hide_banner','-i',mp3,'-af','silencedetect=noise=-35dB:d=0.35','-f','null','-'],capture_output=True,text=True).stderr
sil=[(float(a),float(b)) for a,b in zip(re.findall(r'silence_start: ([\d.]+)',log),re.findall(r'silence_end: ([\d.]+)',log))]
tot=sum(len(t) for t in T);acc=0;cuts=[]
for t in T[:-1]:
    acc+=len(t);alvo=dur*acc/tot
    c=[s for s in sil if abs((s[0]+s[1])/2-alvo)<2.5 and s[1]<dur-0.5]
    # prefere a pausa mais longa perto do alvo (fim de parágrafo costuma ser a maior)
    cuts.append(max(c,key=lambda s:(s[1]-s[0])-0.15*abs((s[0]+s[1])/2-alvo))[1]-0.12 if c else alvo)
for i in range(1,len(cuts)): cuts[i]=max(cuts[i],cuts[i-1]+1.0)
INTRO,FIM=2.2,4.0
durs=[INTRO]+[b-a for a,b in zip([0]+cuts,cuts+[dur])]+[FIM]
with open(f's{n}/l.txt','w') as f:
    for i,d in enumerate(durs): f.write(f"file '{i:02d}.png'\nduration {d:.3f}\n")
    f.write(f"file '{len(durs)-1:02d}.png'\n")
out=f'aula-{n:02d}.mp4'
subprocess.check_call(['ffmpeg','-y','-hide_banner','-loglevel','error','-f','concat','-safe','0','-i',f's{n}/l.txt','-i',mp3,
 '-filter_complex',f'[1:a]adelay={int(INTRO*1000)}:all=1,apad=pad_dur={FIM},loudnorm=I=-16:TP=-1.5[a]','-map','0:v','-map','[a]',
 '-vf','fps=25,format=yuv420p','-c:v','libx264','-preset','veryfast','-tune','stillimage','-crf','20','-c:a','aac','-b:a','160k','-t',f'{sum(durs):.3f}','-movflags','+faststart',out])
print(out,round(sum(durs),1),[round(c,1) for c in cuts],'pausas',len(sil))
