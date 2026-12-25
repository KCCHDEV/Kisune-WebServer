package core

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"errors"
	"net/http"
	"strings"
	"time"
)

// JwtError reports why a token was rejected.
type JwtError struct {
	Reason string
}

func (e JwtError) Error() string { return e.Reason }

// Claims is the decoded JWT payload. Standard fields stay typed; extras are kept in Extra.
type Claims struct {
	Subject   string         `json:"sub,omitempty"`
	Issuer    string         `json:"iss,omitempty"`
	Audience  string         `json:"aud,omitempty"`
	Expires   int64          `json:"exp,omitempty"`
	NotBefore int64          `json:"nbf,omitempty"`
	IssuedAt  int64          `json:"iat,omitempty"`
	Extra     map[string]any `json:"-"`
}

// JwtOptions controls signing and verification.
type JwtOptions struct {
	ExpiresIn     time.Duration
	NotBefore     time.Duration
	Issuer        string
	Audience      string
	LeewaySeconds int64
	Now           time.Time
}

// SignJwt creates an HS256 token. Other algorithms are intentionally unsupported.
func SignJwt(claims Claims, secret string, opts JwtOptions) (string, error) {
	if secret == "" {
		return "", errors.New("jwt secret is empty")
	}
	now := opts.Now
	if now.IsZero() {
		now = time.Now()
	}
	unix := now.Unix()
	claims.IssuedAt = unix
	if opts.ExpiresIn > 0 {
		claims.Expires = unix + int64(opts.ExpiresIn/time.Second)
	}
	if opts.NotBefore > 0 {
		claims.NotBefore = unix + int64(opts.NotBefore/time.Second)
	}
	header, err := json.Marshal(map[string]string{"alg": "HS256", "typ": "JWT"})
	if err != nil {
		return "", err
	}
	payload, err := marshalClaims(claims)
	if err != nil {
		return "", err
	}
	input := encodeSegment(header) + "." + encodeSegment(payload)
	return input + "." + encodeSegment(signHS256(input, secret)), nil
}

// VerifyJwt checks an HS256 token and returns its claims.
func VerifyJwt(token, secret string, opts JwtOptions) (Claims, error) {
	parts := strings.Split(token, ".")
	if len(parts) != 3 {
		return Claims{}, JwtError{Reason: "malformed"}
	}
	headerBytes, err := decodeSegment(parts[0])
	if err != nil {
		return Claims{}, JwtError{Reason: "malformed"}
	}
	var header struct {
		Alg string `json:"alg"`
	}
	if err := json.Unmarshal(headerBytes, &header); err != nil {
		return Claims{}, JwtError{Reason: "malformed"}
	}
	if header.Alg != "HS256" {
		return Claims{}, JwtError{Reason: "alg"}
	}
	expected := signHS256(parts[0]+"."+parts[1], secret)
	given, err := decodeSegment(parts[2])
	if err != nil || !hmac.Equal(expected, given) {
		return Claims{}, JwtError{Reason: "signature"}
	}
	payload, err := decodeSegment(parts[1])
	if err != nil {
		return Claims{}, JwtError{Reason: "malformed"}
	}
	claims, err := unmarshalClaims(payload)
	if err != nil {
		return Claims{}, JwtError{Reason: "malformed"}
	}
	now := opts.Now
	if now.IsZero() {
		now = time.Now()
	}
	unix := now.Unix()
	if claims.Expires != 0 && unix > claims.Expires+opts.LeewaySeconds {
		return Claims{}, JwtError{Reason: "expired"}
	}
	if claims.NotBefore != 0 && unix+opts.LeewaySeconds < claims.NotBefore {
		return Claims{}, JwtError{Reason: "not-yet"}
	}
	if opts.Issuer != "" && claims.Issuer != opts.Issuer {
		return Claims{}, JwtError{Reason: "issuer"}
	}
	if opts.Audience != "" && claims.Audience != opts.Audience {
		return Claims{}, JwtError{Reason: "audience"}
	}
	return claims, nil
}

// BearerToken reads Authorization: Bearer from the request.
func BearerToken(r *http.Request) string {
	header := r.Header.Get("Authorization")
	if len(header) < 8 || !strings.EqualFold(header[:7], "bearer ") {
		return ""
	}
	return strings.TrimSpace(header[7:])
}

// JwtGuard rejects requests without a valid Bearer token.
func JwtGuard(secret string, opts JwtOptions, next http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		token := BearerToken(r)
		if token == "" {
			writeJSON(w, 401, map[string]string{"error": "ต้องมี Bearer token ที่ถูกต้อง", "reason": "missing"})
			return
		}
		if _, err := VerifyJwt(token, secret, opts); err != nil {
			reason := "invalid"
			var jwtErr JwtError
			if errors.As(err, &jwtErr) {
				reason = jwtErr.Reason
			}
			writeJSON(w, 401, map[string]string{"error": "ต้องมี Bearer token ที่ถูกต้อง", "reason": reason})
			return
		}
		next(w, r)
	}
}

func marshalClaims(claims Claims) ([]byte, error) {
	body := map[string]any{}
	for key, value := range claims.Extra {
		body[key] = value
	}
	if claims.Subject != "" {
		body["sub"] = claims.Subject
	}
	if claims.Issuer != "" {
		body["iss"] = claims.Issuer
	}
	if claims.Audience != "" {
		body["aud"] = claims.Audience
	}
	if claims.Expires != 0 {
		body["exp"] = claims.Expires
	}
	if claims.NotBefore != 0 {
		body["nbf"] = claims.NotBefore
	}
	if claims.IssuedAt != 0 {
		body["iat"] = claims.IssuedAt
	}
	return json.Marshal(body)
}

func unmarshalClaims(payload []byte) (Claims, error) {
	var raw map[string]any
	if err := json.Unmarshal(payload, &raw); err != nil {
		return Claims{}, err
	}
	claims := Claims{Extra: map[string]any{}}
	for key, value := range raw {
		switch key {
		case "sub":
			claims.Subject, _ = value.(string)
		case "iss":
			claims.Issuer, _ = value.(string)
		case "aud":
			claims.Audience, _ = value.(string)
		case "exp":
			claims.Expires = jsonInt(value)
		case "nbf":
			claims.NotBefore = jsonInt(value)
		case "iat":
			claims.IssuedAt = jsonInt(value)
		default:
			claims.Extra[key] = value
		}
	}
	return claims, nil
}

func jsonInt(value any) int64 {
	switch n := value.(type) {
	case float64:
		return int64(n)
	case json.Number:
		i, _ := n.Int64()
		return i
	default:
		return 0
	}
}

func signHS256(input, secret string) []byte {
	mac := hmac.New(sha256.New, []byte(secret))
	_, _ = mac.Write([]byte(input))
	return mac.Sum(nil)
}

func encodeSegment(data []byte) string {
	return base64.RawURLEncoding.EncodeToString(data)
}

func decodeSegment(value string) ([]byte, error) {
	return base64.RawURLEncoding.DecodeString(value)
}
