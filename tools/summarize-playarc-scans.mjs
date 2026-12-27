import fs from 'node:fs/promises';
const dir=process.env.PLAYARC_PRIVATE_DIR || `${process.env.LOCALAPPDATA}/PlayArc/laptop-demo`;
const images=[];
for(const service of ['backend','frontend','db','gateway']){
  const report=JSON.parse(await fs.readFile(`${dir}/trivy-os-${service}.json`,'utf8'));
  const findings=(report.Results||[]).flatMap(r=>(r.Vulnerabilities||[]).map(v=>({id:v.VulnerabilityID,package:v.PkgName,installed:v.InstalledVersion,fixed:v.FixedVersion||null,severity:v.Severity})));
  const counts=findings.reduce((a,v)=>(a[v.severity]=(a[v.severity]||0)+1,a),{});
  images.push({service,image:report.ArtifactName,imageId:report.Metadata?.ImageID,createdAt:report.CreatedAt,os:report.Metadata?.OS,counts,findings});
}
const record={checkedAt:new Date().toISOString(),scope:'Fresh OS-package-only scans of the four running image tags. Excludes Java/Node packages and JDK reachability. Does not replace the Phase 7 full inventory.',scanner:'aquasec/trivy@sha256:790fd66d1697395d8693d1acaa1ea702406a20f109b6fc7bac8db623eca6c06c',images,retainedApplicationBlockers:['CVE-2026-47890','CVE-2026-47884'],release:'BLOCKED; no risk acceptance granted'};
await fs.mkdir('docs/playarc/evidence',{recursive:true});
await fs.writeFile('docs/playarc/evidence/os-security-inventory.json',JSON.stringify(record,null,2)+'\n');
console.log(JSON.stringify({images:images.map(({service,counts})=>({service,counts})),release:record.release},null,2));
