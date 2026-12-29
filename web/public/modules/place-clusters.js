// Workspaces get the first anchors, even if hundreds of cafés are nearer
// the city centre. Anchor on real locations, independent of the viewport.
export function clusterPlaces(places, project, spacing=48) {
  const cells=new Map(), groups=[];
  for (const kind of ['coworking','cafe']) {
    for (const place of places) {
      if (place.kind!==kind) continue;
      const {x,y}=project(place);
      const col=Math.floor(x/spacing), row=Math.floor(y/spacing);
      let closest, distance=spacing;
      for (let i=col-1;i<=col+1;i++) {
        for (let j=row-1;j<=row+1;j++) {
          const other=cells.get(i+','+j);
          if (!other) continue;
          const gap=Math.max(Math.abs(other.x-x),Math.abs(other.y-y));
          if (gap<distance) { distance=gap; closest=other; }
        }
      }
      if (closest) closest.items.push(place);
      else {
        const group={x,y,anchor:place,items:[place]};
        groups.push(group);
        cells.set(col+','+row,group);
      }
    }
  }
  return groups;
}
