"""Body-role names are internal; the FBX node names and paths stay intact."""
ALIASES = {"hips":"pelvis","spine":"spine_01","spine1":"spine_02","spine2":"spine_03","neck":"neck_01"}
for side, suffix in (("left","l"),("right","r")):
    for name, target in (("upleg","thigh"),("leg","calf"),("foot","foot"),("toebase","ball"),
                         ("shoulder","clavicle"),("arm","upperarm"),("forearm","lowerarm"),("hand","hand")):
        ALIASES[side+name] = target+"_"+suffix
    for finger, target in (("thumb","thumb"),("index","index"),("middle","middle"),("ring","ring"),("pinky","pinky")):
        for i in (1,2,3):
            ALIASES[f"{side}hand{finger}{i}"] = f"{target}_{i:02}_{suffix}"

def name_of(name):
    raw = name.rsplit(":",1)[-1].lower()
    return ALIASES.get(raw,raw)
