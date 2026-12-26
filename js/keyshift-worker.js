// Pitch shifter that runs on the device. Phase vocoder with locked peaks, then resampling. One schedule of keys per song.
const N=2048,H=512,HF=N/2,win=new Float32Array(N).map((_,i)=>.5-.5*Math.cos(2*Math.PI*i/N)),NORM=1/(N/H*.375);
const co=new Float64Array(HF),si=new Float64Array(HF),rv=new Uint16Array(N);
for(let i=0;i<HF;i++){co[i]=Math.cos(2*Math.PI*i/N);si[i]=Math.sin(2*Math.PI*i/N)}
for(let i=0;i<N;i++){let r=0;for(let b=0;b<11;b++)r|=(i>>b&1)<<(10-b);rv[i]=r}
function fft(re,im){for(let i=0;i<N;i++){const j=rv[i];if(j>i){let t=re[i];re[i]=re[j];re[j]=t;t=im[i];im[i]=im[j];im[j]=t}}
  for(let s=2;s<=N;s<<=1){const h=s>>1,st=N/s;for(let i=0;i<N;i+=s)for(let j=0,k=0;j<h;j++,k+=st){const a=i+j,b=a+h,c=co[k],d=si[k],x=re[b]*c+im[b]*d,y=im[b]*c-re[b]*d;re[b]=re[a]-x;im[b]=im[a]-y;re[a]+=x;im[a]+=y}}}
// writes x[a..b) shifted by `semis` into out, fading in over the first `fade` samples when joining an earlier part
function seg(x,a,b,semis,out,fade,tick){
  const put=(i,v)=>{const w=fade&&i-a<fade?(i-a)/fade:1;out[i]=w<1?out[i]*(1-w)+v*w:v};
  const end=Math.min(out.length,b+(b<out.length?fade||441:0));
  if(!semis){for(let i=a;i<end;i++)put(i,x[i]);return}
  const R=2**(semis/12),Ha=H/R,PRE=6144,o0=a-PRE,re=new Float64Array(N),im=new Float64Array(N),mag=new Float64Array(HF+1),ph=new Float64Array(HF+1),pp=new Float64Array(HF+1),sy=new Float64Array(HF+1),ns=new Float64Array(HF+1),pk=new Int32Array(HF+1);
  const SZ=1<<15,M=SZ-1,ring=new Float32Array(SZ);let op=0,ps=0,first=true,i=a;
  const rp=i=>(i-o0)*R-HF*(R-1);
  for(let f=0;i<end;f++){
    const s=Math.round(o0+f*Ha);
    for(let k=0;k<N;k++){const q=s+k;re[k]=(q>=0&&q<x.length?x[q]:0)*win[k];im[k]=0}
    fft(re,im);
    for(let k=0;k<=HF;k++){mag[k]=Math.hypot(re[k],im[k]);ph[k]=Math.atan2(im[k],re[k])}
    if(first){sy.set(ph);first=false}
    else{const ha=s-ps;let n=0;
      for(let k=0;k<=HF;k++){const m=mag[k];if(m>=(k>0?mag[k-1]:0)&&m>=(k>1?mag[k-2]:0)&&m>(k<HF?mag[k+1]:0)&&m>(k<HF-1?mag[k+2]:0))pk[n++]=k}
      if(!n)sy.set(ph);
      else{let lo=0;for(let p=0;p<n;p++){const k=pk[p],om=2*Math.PI*k/N;let d=ph[k]-pp[k]-om*ha;d-=2*Math.PI*Math.round(d/(2*Math.PI));
        const v=sy[k]+(om+d/ha)*H,hi=p<n-1?(k+pk[p+1])>>1:HF;for(let q=lo;q<=hi;q++)ns[q]=v+ph[q]-ph[k];lo=hi+1}sy.set(ns)}}
    pp.set(ph);ps=s;
    for(let k=0;k<=HF;k++){re[k]=mag[k]*Math.cos(sy[k]);im[k]=-mag[k]*Math.sin(sy[k])}
    for(let k=1;k<HF;k++){re[N-k]=re[k];im[N-k]=-im[k]}
    fft(re,im);
    for(let k=0;k<N;k++)ring[(op+k)&M]+=re[k]/N*win[k]*NORM;
    op+=H;
    for(;i<end;i++){const r=rp(i),j=Math.floor(r);if(j+3>=op)break;const t=r-j,y0=ring[(j-1)&M],y1=ring[j&M],y2=ring[(j+1)&M],y3=ring[(j+2)&M];
      put(i,(((-.5*y0+1.5*y1-1.5*y2+.5*y3)*t+(y0-2.5*y1+2*y2-.5*y3))*t+(-.5*y0+.5*y2))*t+y1)}
    // clear what the next frames will write into
    for(let k=0;k<H;k++)ring[(op+N-H+k)&M]=0;
    if(f%400===0)tick(i);
  }
}
self.onmessage=e=>{const{x,sr,segs}=e.data;try{const L=x.length,y=new Float32Array(L);
  segs.forEach((g,n)=>seg(x,Math.round(g[0]*sr),n<segs.length-1?Math.round(segs[n+1][0]*sr):L,g[1],y,n?441:0,i=>postMessage({p:i/L})));
  const z=new Int16Array(L);for(let i=0;i<L;i++){const q=y[i]*.97;z[i]=q>1?32767:q<-1?-32768:q*32767}postMessage({z},[z.buffer])}catch(x){postMessage({err:String(x&&x.message||x)})}};
