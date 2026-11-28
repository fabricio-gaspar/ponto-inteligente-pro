interface ReferenceImage {
  Bytes?: Uint8Array;
  S3Object?: { Bucket?: string; Name?: string; Version?: string };
}

// Accept only the reference returned by GetFaceLivenessSessionResults.
// The browser never supplies an image or storage location for this comparison.
export function comparisonTarget(image: ReferenceImage | undefined) {
  if (image?.Bytes?.length) return { Bytes: image.Bytes };
  const object = image?.S3Object;
  if (object?.Bucket && object.Name) return { S3Object: object };
  return null;
}
