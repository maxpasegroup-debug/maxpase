import * as T from "three";
import { gardenEye, gardenPoint } from "./journey-garden-layout";

export const gardenSunDirection = gardenPoint(1115, 234, 100).sub(gardenEye).normalize();

export function addJourneySky(scene: T.Scene, dark: boolean) {
  const uniforms = {
    zenith: { value: new T.Color(dark ? "#111940" : "#6196ed") },
    horizon: { value: new T.Color(dark ? "#8165a3" : "#eda1b2") },
    cloudColor: { value: new T.Color(dark ? "#745582" : "#ffd9de") },
    glow: { value: new T.Color(dark ? "#dee8ff" : "#ffde99") },
    night: { value: Number(dark) },
    sun: { value: gardenSunDirection },
  };
  const material = new T.ShaderMaterial({
    side: T.BackSide,
    depthWrite: false,
    toneMapped: false,
    uniforms,
    vertexShader: `
      varying vec3 ray;
      void main() {
        ray = mat3(modelMatrix) * position;
        // An infinitely distant sky responds to the camera's rotation alone.
        vec4 clip = projectionMatrix * vec4(mat3(viewMatrix) * ray, 1.);
        gl_Position = clip.xyww;
      }
    `,
    fragmentShader: `
      varying vec3 ray;
      uniform vec3 zenith, horizon, cloudColor, glow, sun;
      uniform float night;
      float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
      float noise2(vec2 p){
        vec2 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);
        return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+vec2(1.)),f.x),f.y);
      }
      float clouds(vec2 p){return .56*noise2(p)+.28*noise2(p*2.07)+.12*noise2(p*4.2)+.04*noise2(p*8.4);}
      void main(){
        vec3 d=normalize(ray);
        float elevation=smoothstep(-.055,.26,d.y);
        vec3 color=mix(horizon,zenith,elevation);
        float angle=length(d-sun);
        vec2 p=d.xz/max(.065,d.y+.19);
        vec2 cloudUv=p*vec2(1.2,3.5)+vec2(13.3,7.1);
        float layer=clouds(cloudUv);
        float wisps=smoothstep(.43,.72,layer)*smoothstep(-.07,.07,d.y);
        if (night > .5) {
          color=mix(color,glow,.37*exp(-angle*5.3));
          color=mix(color,cloudColor,wisps*.47);
          color+=glow*(.38*exp(-angle*20.)+.68*exp(-angle*62.));
          color=mix(color,vec3(1.,.982,.90),1.-smoothstep(.020,.023,angle));
        } else {
          float haze=exp(-angle*5.5);
          color=mix(color,vec3(1.,.53,.23),.64*haze);

          // Brighten the sunward face of each thin cloud while preserving its body.
          vec2 sunUv=sun.xz/max(.065,sun.y+.19)*vec2(1.2,3.5)+vec2(13.3,7.1);
          vec2 toSun=(sunUv-cloudUv)/max(.001,length(sunUv-cloudUv));
          float towardLight=clouds(cloudUv+toSun*.095);
          float rim=clamp((layer-towardLight)*6.,0.,1.);
          vec3 cloudLight=mix(cloudColor,vec3(1.,.71,.37),haze*(.37+.60*rim));
          color=mix(color,cloudLight,wisps*.73);

          // Forward-scattered light remains bright outside the edge of the disc.
          float beyondLimb=max(0.,angle-.017);
          float corona=exp(-pow(beyondLimb/.022,2.));
          float halo=exp(-pow(beyondLimb/.053,2.))*(1.-smoothstep(.072,.107,angle));
          vec3 side=normalize(cross(sun,vec3(0.,1.,0.)));
          vec2 offset=vec2(dot(d,side),dot(d,cross(side,sun)));
          vec2 bearing=offset/max(length(offset),.0001);
          float shafts=smoothstep(.29,.78,noise2(bearing*4.2+vec2(17.,5.)));
          float scattered=shafts*exp(-beyondLimb*24.)*(1.-smoothstep(.047,.092,angle));
          color=mix(color,vec3(1.,.58,.18),.82*halo);
          color+=vec3(.46,.28,.085)*halo + vec3(.24,.22,.12)*scattered;
          color=mix(color,vec3(1.,.995,.77),.91*corona);
          float core=1.-smoothstep(.018,.021,angle);
          vec3 sunlight=mix(vec3(1.,.995,.83),vec3(1.,1.,.98),1.-smoothstep(.003,.020,angle));
          color=mix(color,sunlight,core);
        }
        vec2 cell=vec2(atan(d.z,d.x)*340.,d.y*460.);
        color+=vec3(.56)*night*step(.988,hash(floor(cell)))*(1.-smoothstep(.04,.27,length(fract(cell)-.5)))*smoothstep(.03,.4,d.y);
        gl_FragColor=vec4(color,1.);
        #include <colorspace_fragment>
      }
    `,
  });
  const sky = new T.Mesh(new T.SphereGeometry(250, 48, 24), material);
  sky.name = "Sky";
  sky.userData.excludeFromModel = true;
  sky.position.copy(gardenEye);
  sky.renderOrder = -100;
  sky.frustumCulled = false;
  scene.add(sky);
}
