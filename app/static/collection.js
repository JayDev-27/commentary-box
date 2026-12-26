import * as T from './vendor/three.module.min.js';

// Print the faces once. All movement, lighting and reflections happen in WebGL.
function artwork(image, index) {
  const page = document.createElement('canvas');
  page.width = 800;
  page.height = 1080;
  const c = page.getContext('2d');
  const cream = '#faf7f2', orange = '#ff8851', ink = '#10101c';
  function rect(color,x,y,w,h) {
    c.fillStyle=color;
    c.fillRect(x,y,w,h);
  }
  function label(text,x,y,size,color=cream,font='bold monospace',width=700) {
    c.fillStyle=color;
    c.font=font.replace(' ', ' '+size+'px ');
    c.fillText(text,x,y,width);
  }
  rect(ink,0,0,800,1080);
  const w=image.naturalWidth, h=image.naturalHeight/(index===1?2:1);
  const sw=Math.min(w,h*740/860);
  c.drawImage(image,(w-sw)*[.71,.51,.6,.5][index],0,sw,h,30,84,740,860);
  const fade=c.createLinearGradient(0,340,0,935);
  fade.addColorStop(0,'#10101c00');
  fade.addColorStop(1,'#10101cf5');
  rect(fade,30,84,740,860);
  label('COMMENTARY BOX',36,56,30,cream,'900 Arial');
  label('CB—0'+(index+1)+' / 04',555,55,29,orange);
  if(index===2){
    rect('#10101ca6',30,84,740,860);
    label('शाबाश!',65,395,185,cream,'900 sans-serif',670);
    for(let j=0;j<65;j++){
      const a=12+Math.abs(Math.sin(j*.37)*Math.cos(j*.12))*182;
      rect(j<43?orange:cream,76+j*10,530-a/2,6,a);
    }
  }
  if(index===3){
    rect('#10101cbb',30,84,740,860);
    label('SET COMPLETE',75,198,43,cream);
    label('15/15',60,460,246,cream,'900 Arial',666);
    for(let j=0;j<15;j++)rect(orange,75+44*j,522,34,80);
    label('SAMPLE REPORT',75,668,30);
  }
  c.save();
  c.translate(60,854);
  c.rotate(-.09);
  c.transform(1,0,-.15,1,0,0);
  label(['MATCH DAY','REP 10','ON AIR','FULL TIME'][index],0,0,160,index%2?cream:orange,'1000 system-ui',656);
  c.strokeStyle=orange;
  c.lineWidth=10;
  c.beginPath();
  c.moveTo(8,32);c.quadraticCurveTo(244,4,600,43);c.lineTo(311,37);c.stroke();
  c.restore();
  rect(orange,30,944,740,5);
  label(['HOME GROUND','SQUATS  /  10 OF 15','9 LANGUAGES','BODYWEIGHT SQUATS'][index],36,1021,30);
  for(let j=0;j<56;j++)rect(cream,550+j*4,981,1+(j*j%7)%3,49);
  const map=new T.CanvasTexture(page);
  map.colorSpace=T.SRGBColorSpace;
  map.anisotropy=4;
  return map;
}

function frameMaterial(){
  // A strip-light reflection follows the surface normal around the bevel and cable.
  return new T.ShaderMaterial({
    vertexShader:`varying vec3 n; varying vec3 p;
      void main(){n=normalMatrix*normal; p=position;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec3 n; varying vec3 p;
      void main(){
        vec3 r=reflect(vec3(0.,0.,-1.),normalize(n));
        float t=dot(r,vec3(2.,3.,1.))+p.x*2.6+p.y*1.2;
        float s=.5+.5*sin(t*3.);
        vec3 col=mix(vec3(.07,.055,.11),vec3(.64,.62,.73),s*s);
        col+=vec3(.6)*pow(s,22.)+vec3(.75,.24,.07)*pow(1.-s,8.);
        gl_FragColor=vec4(col,1.);
      }`
  });
}

export async function storyScene(root,hero) {
  const host=root.querySelector('.backdrop');
  const slots=[...root.querySelectorAll('.print')];
  const motion=matchMedia('(prefers-reduced-motion: reduce)');
  const photos=slots.map(slot=>slot.querySelector('img'));
  for(const photo of photos) photo.loading='eager';
  await Promise.all(photos.map(photo=>photo.decode()));
  const renderer=new T.WebGLRenderer({alpha:true,antialias:true});
  host.append(renderer.domElement);
  const scene=new T.Scene(), camera=new T.OrthographicCamera(-1,1,1,-1,1,5000);
  camera.position.z=2500;
  const metal=frameMaterial();
  const shape=new T.Shape();
  const x=1,y=1.35,r=.064;
  shape.moveTo(-x+r,-y);
  shape.lineTo(x-r,-y); shape.quadraticCurveTo(x,-y,x,-y+r);
  shape.lineTo(x,y-r); shape.quadraticCurveTo(x,y,x-r,y);
  shape.lineTo(-x+r,y); shape.quadraticCurveTo(-x,y,-x,y-r);
  shape.lineTo(-x,-y+r); shape.quadraticCurveTo(-x,-y,-x+r,-y);
  const rim=new T.ExtrudeGeometry(shape,{depth:.045,bevelThickness:.02,bevelSize:.02,bevelSegments:4});
  const plane=new T.PlaneGeometry(1.946,2.626);
  const cards=photos.map((photo,index)=>{
    const group=new T.Group();
    const face=new T.Mesh(plane,new T.MeshBasicMaterial({map:artwork(photo,index)}));
    face.position.z=.067;
    group.add(new T.Mesh(rim,metal),face);
    const sheen=new T.Mesh(plane,new T.ShaderMaterial({
      transparent:true,depthWrite:false,
      uniforms:{sweep:{value:0}},
      vertexShader:`varying vec2 v; void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader:`varying vec2 v;uniform float sweep;void main(){
        float d=abs(v.x+.42*v.y-sweep);
        gl_FragColor=vec4(1.,.88,.78,.16*exp(-d*12.)+.16*exp(-d*110.));}`
    }));
    sheen.position.z=.069;
    group.add(sheen);
    scene.add(group);
    return {group,sheen};
  });
  // Two strands wind around a tilted loop, crossing in front of and behind the print.
  const cable=new T.Group();
  for(const side of [-1,1]){
    const points=Array.from({length:480},(_,j)=>{
      const a=j*Math.PI/240, twist=side*.017*Math.sin(48*a);
      return new T.Vector3((1.63+twist)*Math.cos(a),(1.73+twist)*Math.sin(a),side*.017*Math.cos(48*a));
    });
    cable.add(new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(points,true),720,.018,8,true),metal));
  }
  // Share geometry, but keep each loop attached even when two prints are visible.
  for (const card of cards) {
    card.loop=cable.clone();
    scene.add(card.loop);
  }
  let visible=false, pending=0, lost=false;
  function draw(){
    pending=0;
    if(!visible||motion.matches||hero.hidden||document.hidden||lost)return;
    const {width:w,height:h,top,left}=host.getBoundingClientRect();
    if(!w||!h)return;
    if(camera.right!==w||camera.bottom!==-h){
      renderer.setPixelRatio(Math.min(devicePixelRatio,1.75));
      renderer.setSize(w,h,false);
      Object.assign(camera,{left:0,right:w,top:0,bottom:-h});
      camera.updateProjectionMatrix();
    }
    const slotsBox=slots.map(slot=>slot.getBoundingClientRect());

    const scale=Math.min(slotsBox[0].width/3.36,slotsBox[0].height/3.45);

    slotsBox.forEach((box,i)=>{
      const {group,sheen,loop}=cards[i];
      const cy=box.top-top+box.height/2, cx=box.left-left+box.width/2;
      const delta=(box.top+box.height/2-innerHeight/2)/h;
      const direction=i%2?-1:1;
      group.visible=cy>-scale*2&&cy<h+scale*2;
      group.position.set(cx,-cy,0);
      group.scale.setScalar(scale);
      group.rotation.set(.08+delta*.5,direction*(delta*1.55-.14),direction*(-.13+delta*.5));
      sheen.material.uniforms.sweep.value=.18+delta*4;
      loop.visible=group.visible;
      loop.position.copy(group.position);
      loop.scale.copy(group.scale);
      loop.rotation.set(1.05,.1,direction*(.48+delta*1.3),'ZXY');
    });
    renderer.render(scene,camera);
    root.classList.add('rendered');
  }
  function schedule(){
    if(motion.matches||lost)root.classList.remove('rendered');
    else if(visible&&!pending)pending=requestAnimationFrame(draw);
  }
  renderer.domElement.addEventListener('webglcontextlost',()=>{lost=true;schedule()});
  renderer.domElement.addEventListener('webglcontextrestored',()=>{lost=false;schedule()});
  new IntersectionObserver(([entry])=>{visible=entry.isIntersecting;schedule()}).observe(host.parentElement);
  const resize=new ResizeObserver(schedule);
  resize.observe(host);
  slots.forEach(slot=>resize.observe(slot.parentElement));
  motion.addEventListener('change',schedule);
  document.addEventListener('visibilitychange',schedule);
  addEventListener('scroll',schedule,{passive:true});
  addEventListener('resize',schedule);
}
