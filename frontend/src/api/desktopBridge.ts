export const desktopMode =
  new URLSearchParams(location.search).get("desktop") === "1";
export function native(path: string) {
  if (
    !desktopMode ||
    !/^(local|cloud|pan|recordings|video\/\d+\/\d+|upload\/[\w-]+)$/.test(path)
  )
    return false;
  location.assign("/native/" + path);
  return true;
}
