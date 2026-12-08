import RAPIER from '@dimforge/rapier3d-compat';
export const CARD = { width:2.05, height:2.9, anchor:1.88, anchorZ:-.025 };
export const STEP=1/60;
export const SEGMENT_LENGTH=.72;
export function clampBadgeDrag(target,anchor,out){
 const cx=anchor.x,cy=anchor.y-CARD.anchor,cz=anchor.z-CARD.anchorZ;
 const dx=target.x-cx,dy=target.y-cy,dz=target.z-cz,length=Math.hypot(dx,dy,dz),max=SEGMENT_LENGTH*3+1.3;
 const scale=length>max?max/length:1;out.x=cx+dx*scale;out.y=cy+dy*scale;out.z=cz+dz*scale;return out;
}
export function createBadgePhysics(reduced=false){
 const world=new RAPIER.World({x:0,y:-40,z:0});world.timestep=STEP;world.numSolverIterations=12;
 const anchor={x:0,y:4.5,z:0};
 const fixed=world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(anchor.x,anchor.y,0));
 const joints=[];
 for(let i=1;i<=3;i++){
  const body=world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(reduced?0:.16*i,anchor.y-SEGMENT_LENGTH*i,0).setLinearDamping(1.2).setAngularDamping(2).setCanSleep(true));
  world.createCollider(RAPIER.ColliderDesc.ball(.045).setMass(.12).setCollisionGroups(0x00010000),body);
  const parent=i===1?fixed:joints[i-2],zero={x:0,y:0,z:0};
  world.createImpulseJoint(RAPIER.JointData.spring(SEGMENT_LENGTH,450,6,zero,zero),parent,body,true);
  // A generous safety limit prevents unstable overstretch without blocking a downward pull.
  world.createImpulseJoint(RAPIER.JointData.rope(SEGMENT_LENGTH+ .5,zero,zero),parent,body,true);
  joints.push(body);
 }
 const start={x:reduced?0:.48,y:anchor.y-3*SEGMENT_LENGTH-CARD.anchor-.3,z:-CARD.anchorZ};
 const body=world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(start.x,start.y,start.z).setLinearDamping(1).setAngularDamping(2).setCanSleep(true).setAdditionalSolverIterations(6));
 world.createCollider(RAPIER.ColliderDesc.cuboid(CARD.width/2,CARD.height/2,.045).setMass(1).setCollisionGroups(0x00010000),body);
 world.createImpulseJoint(RAPIER.JointData.spherical({x:0,y:0,z:0},{x:0,y:CARD.anchor,z:CARD.anchorZ}),joints[2],body,true);
 return {world,anchor,fixed,joints,body,start};
}
