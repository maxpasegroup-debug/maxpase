import NextImage, { type ImageProps } from "next/image";

export { NextImage as Image };

// Protected previews must send the viewer's cookies to the original file handler.
export function PrivateImage(props: ImageProps) {
  return <NextImage {...props} unoptimized />;
}
