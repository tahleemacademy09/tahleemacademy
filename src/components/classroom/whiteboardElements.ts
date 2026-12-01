export type WBTool = "pen"|"highlighter"|"eraser"|"line"|"rect"|"circle"|"arrow"|"text"|"pan";
export interface WBStroke {
  type:"stroke"; color:string; lineWidth:number; points:{x:number;y:number}[];
  dash?:number[]; opacity?:number;
}
export interface WBShape {
  type:"rect"|"circle"|"line"|"arrow";
  color:string; lineWidth:number; fill?:string;
  x1:number; y1:number; x2:number; y2:number;
}
export interface WBText {
  type:"text"; color:string; fontSize:number; fontFamily:string;
  x:number; y:number; text:string;
}
export interface WBImage {
  type:"image"; dataUrl:string; x:number; y:number; w:number; h:number;
}
export type WBElement = WBStroke|WBShape|WBText|WBImage;

export function drawElement(ctx:CanvasRenderingContext2D, el:WBElement){
  ctx.save();
  if(el.type==="stroke"){
    const s=el as WBStroke;
    if(!s.points||s.points.length<1){ctx.restore();return;}
    ctx.globalAlpha=s.opacity??1;
    ctx.strokeStyle=s.color; ctx.lineWidth=s.lineWidth;
    ctx.lineCap="round"; ctx.lineJoin="round";
    if(s.dash)ctx.setLineDash(s.dash);
    ctx.beginPath();
    if(s.points.length===1){ctx.arc(s.points[0].x,s.points[0].y,s.lineWidth/2,0,Math.PI*2);ctx.fillStyle=s.color;ctx.fill();}
    else{
      ctx.moveTo(s.points[0].x,s.points[0].y);
      for(let i=1;i<s.points.length;i++){
        const p0=s.points[i-1],p1=s.points[i];
        ctx.quadraticCurveTo(p0.x,p0.y,(p0.x+p1.x)/2,(p0.y+p1.y)/2);
      }
      ctx.lineTo(s.points[s.points.length-1].x,s.points[s.points.length-1].y);
      ctx.stroke();
    }
  } else if(el.type==="rect"){
    const s=el as WBShape;
    ctx.strokeStyle=s.color; ctx.lineWidth=s.lineWidth;
    if(s.fill){ctx.fillStyle=s.fill;ctx.fillRect(s.x1,s.y1,s.x2-s.x1,s.y2-s.y1);}
    ctx.strokeRect(s.x1,s.y1,s.x2-s.x1,s.y2-s.y1);
  } else if(el.type==="circle"){
    const s=el as WBShape;
    ctx.strokeStyle=s.color; ctx.lineWidth=s.lineWidth;
    const rx=Math.abs(s.x2-s.x1)/2, ry=Math.abs(s.y2-s.y1)/2;
    const cx=(s.x1+s.x2)/2, cy=(s.y1+s.y2)/2;
    ctx.beginPath(); ctx.ellipse(cx,cy,rx,ry,0,0,Math.PI*2);
    if(s.fill){ctx.fillStyle=s.fill;ctx.fill();}
    ctx.stroke();
  } else if(el.type==="line"){
    const s=el as WBShape;
    ctx.strokeStyle=s.color; ctx.lineWidth=s.lineWidth;
    ctx.beginPath(); ctx.moveTo(s.x1,s.y1); ctx.lineTo(s.x2,s.y2); ctx.stroke();
  } else if(el.type==="arrow"){
    const s=el as WBShape;
    ctx.strokeStyle=s.color; ctx.fillStyle=s.color; ctx.lineWidth=s.lineWidth;
    const dx=s.x2-s.x1, dy=s.y2-s.y1, len=Math.hypot(dx,dy)||1;
    const ux=dx/len, uy=dy/len;
    const headLen=Math.max(16,s.lineWidth*4);
    ctx.beginPath(); ctx.moveTo(s.x1,s.y1); ctx.lineTo(s.x2,s.y2); ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(s.x2,s.y2);
    ctx.lineTo(s.x2-headLen*(ux-uy*0.5),s.y2-headLen*(uy+ux*0.5));
    ctx.lineTo(s.x2-headLen*(ux+uy*0.5),s.y2-headLen*(uy-ux*0.5));
    ctx.closePath(); ctx.fill();
  } else if(el.type==="text"){
    const s=el as WBText;
    ctx.fillStyle=s.color; ctx.font=`${s.fontSize}px ${s.fontFamily}`;
    ctx.textBaseline="top";
    s.text.split("\n").forEach((line,i)=>ctx.fillText(line,s.x,s.y+i*(s.fontSize*1.25)));
  } else if(el.type==="image"){
    const s=el as WBImage;
    const img=new Image(); img.src=s.dataUrl;
    if(img.complete)ctx.drawImage(img,s.x,s.y,s.w,s.h);
    else img.onload=()=>{const c2=canvasCache.get(img.src);if(c2){const cx2=c2.getContext("2d");if(cx2)cx2.drawImage(img,s.x,s.y,s.w,s.h);}};
  }
  ctx.restore();
}
// tiny global image cache to avoid flicker
export const canvasCache=new Map<string,HTMLCanvasElement>();