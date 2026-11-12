package internalcall

// The shared test vector. Mission Control pins the same numbers in
// internal/outbox/outbox_test.go beside its signer, so the two sides cannot
// drift. The key is the 32 ASCII characters below. The expected body hash and
// signature were also checked with openssl, not only with this package.
const (
	vectorKeyRaw    = "0123456789abcdef0123456789abcdef"
	vectorKeyB64    = "MDEyMzQ1Njc4OWFiY2RlZjAxMjM0NTY3ODlhYmNkZWY="
	vectorKeyID     = "k1"
	vectorMethod    = "POST"
	vectorPath      = "/internal/v1/events"
	vectorTimestamp = "1760000000"
	vectorNow       = int64(1760000000)
	vectorNonce     = "AAAAAAAAAAAAAAAAAAAAAA"
	vectorBody      = `{"event_id":"018f0000-0000-7000-8000-000000000001","event":"product.published","entity":"product","entity_id":"018f0000-0000-7000-8000-0000000000aa","entity_version":1,"tags":["product:018f0000-0000-7000-8000-0000000000aa","products"]}`
	vectorCanonical = "NORAVE-HMAC-V1\nPOST\n/internal/v1/events\nk1\n1760000000\nAAAAAAAAAAAAAAAAAAAAAA\ne55246c51a9350a155b5aa684454992fe7c1cd0e8596db8dcab7be5a8daa3469"
	vectorSignature = "v1=def441465f7e65a3b8366d33fc7ad605331db6a4f784965ee7a6d8ea518a9001"
)
