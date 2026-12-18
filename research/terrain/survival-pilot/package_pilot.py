"""Package only the standalone Bedrock pilot, not any of its build inputs."""
import argparse, json
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED
a=argparse.ArgumentParser()
a.add_argument("pack",type=Path)
a.add_argument("output",type=Path)
args=a.parse_args()
root=args.pack
files=["manifest.json","dimensions/beta_test.json","scripts/main.js"]
files += [f"structures/goldenrock_pilot/tile_{i}_{j}.mcstructure" for i in range(5) for j in range(5)]
assert json.loads((root/"dimensions/beta_test.json").read_text())["minecraft:dimension"]["description"]["identifier"]=="goldenrock:beta_test"
if args.output.suffix.lower()!=".mcpack": raise ValueError("Output must be a .mcpack")
with ZipFile(args.output,"x",ZIP_DEFLATED) as z:
 for f in files: z.write(root/f,f)
with ZipFile(args.output) as z:
 assert z.testzip() is None and set(z.namelist())==set(files)
 for f in files: assert z.read(f)==(root/f).read_bytes()
print(f"Verified {len(files)} entries in {args.output.name}")
