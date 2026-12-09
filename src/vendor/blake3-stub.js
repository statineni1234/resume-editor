// The engine hashes with BLAKE3 when available and falls back to DJB2; the BLAKE3 package does not bundle, so use the fallback.
throw new Error('blake3 disabled');
