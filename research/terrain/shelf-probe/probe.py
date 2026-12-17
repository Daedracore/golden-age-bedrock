"""Diagnostic marker only. Never include this module in the installer."""
import json
from pathlib import Path


def install(bp):
    def emit(folder, kind, name, **fields):
        description = {"identifier": "ga:" + name}
        if kind == "feature_rules":
            description["places_feature"] = fields.pop("places_feature")
        obj = {"format_version": "1.13.0", "minecraft:" + kind: {"description": description, **fields}}
        path = bp / folder / (name + ".json")
        assert not path.exists()
        path.write_text(json.dumps(obj), encoding="utf8")

    emit("features", "single_block_feature", "probe_marker", places_block="minecraft:gold_block",
         may_replace=["minecraft:air"], enforce_placement_rules=False, enforce_survivability_rules=False)
    emit("features", "scatter_feature", "probe_density", places_feature="ga:probe_marker",
         iterations="((v.worldx+602)*(v.worldx+602)/196 + (v.worldz+224)*(v.worldz+224)/100 + "
                    "(v.worldy-74)*(v.worldy-74)/12 + 0.35*q.noise(v.worldx/9+v.worldy/7,v.worldz/9)) < 1 ? 1 : 0",
         x=0, y=0, z=0)
    emit("features", "scatter_feature", "probe_band", places_feature="ga:probe_density",
         iterations="v.worldx >= -618 && v.worldx <= -586 && v.worldz >= -236 && v.worldz <= -212 ? 9 : 0",
         x=0, z=0, y={"distribution": "fixed_grid", "extent": [0, 8], "step_size": 1})
    axis = {"distribution": "fixed_grid", "extent": [0, 15], "step_size": 1}
    emit("feature_rules", "feature_rules", "probe_shelf", places_feature="ga:probe_band",
         conditions={"placement_pass": "final_pass", "minecraft:biome_filter": [
             {"test": "has_biome_tag", "value": "overworld"}]},
         distribution={"iterations": 256, "coordinate_eval_order": "zxy", "x": axis, "z": axis, "y": 70})
