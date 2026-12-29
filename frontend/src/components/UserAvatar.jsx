import { useEffect, useState } from "react";
import { fetchPhotoBlobUrl, getPhotoCacheGeneration } from "../api";

const SIZE_CLASSES = {
  sm: "w-8 h-8 text-[13px]",
  row: "w-11 h-11 text-[16px]",
  md: "w-14 h-14 text-[20px]",
  lg: "w-24 h-24 text-[30px]",
};

function getInitials(name, kind) {
  if (!name || !String(name).trim()) return kind === "admin" ? "AD" : "ST";
  return String(name)
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0].toUpperCase())
    .join("");
}

export default function UserAvatar({
  kind = "student",
  id,
  name,
  hasPhoto = false,
  photoVersion = "",
  size = "sm",
  className = "",
}) {
  const sizeCls = SIZE_CLASSES[size] || SIZE_CLASSES.sm;
  const verStr = photoVersion ? String(photoVersion) : "";
  const [cacheGen, setCacheGen] = useState(() => getPhotoCacheGeneration());
  const requestKey = hasPhoto && id ? `${kind}::${id}::${verStr}::${cacheGen}` : "";
  const [loaded, setLoaded] = useState({ key: "", url: "", failed: false });

  useEffect(() => {
    const handleCacheCleared = () => {
      setCacheGen(getPhotoCacheGeneration());
    };
    window.addEventListener("rnsit:photo-cache-cleared", handleCacheCleared);
    return () => {
      window.removeEventListener("rnsit:photo-cache-cleared", handleCacheCleared);
    };
  }, []);

  useEffect(() => {
    if (!requestKey) return undefined;
    let active = true;
    fetchPhotoBlobUrl(kind, id, verStr)
      .then((url) => {
        if (!active) return;
        setLoaded({ key: requestKey, url, failed: false });
      })
      .catch(() => {
        if (!active) return;
        setLoaded({ key: requestKey, url: "", failed: true });
      });
    return () => {
      active = false;
    };
  }, [requestKey, kind, id, verStr]);

  const showImage =
    Boolean(requestKey) &&
    loaded.key === requestKey &&
    Boolean(loaded.url) &&
    !loaded.failed;

  if (showImage) {
    return (
      <img
        src={loaded.url}
        alt={name ? `${name} profile photo` : "Profile photo"}
        onError={() => {
          const latestGen = getPhotoCacheGeneration();
          if (latestGen !== cacheGen) {
            setCacheGen(latestGen);
            return;
          }
          setLoaded({ key: requestKey, url: "", failed: true });
        }}
        className={`${sizeCls} rounded-full object-cover shrink-0 border border-[var(--border-default)] bg-[var(--bg-elevated)] ${className}`}
      />
    );
  }

  return (
    <div
      aria-label={name ? `${name} initials` : "User initials"}
      className={`${sizeCls} rounded-full shrink-0 bg-[var(--bg-elevated)] border border-[var(--border-default)] text-[var(--text-primary)] font-serif-display font-medium flex items-center justify-center select-none ${className}`}
    >
      {getInitials(name, kind)}
    </div>
  );
}
