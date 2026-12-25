package core

import (
	"encoding/base64"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"
)

func TestJwtRoundTrip(t *testing.T) {
	token, err := SignJwt(Claims{Subject: "u1", Extra: map[string]any{"role": "admin"}}, "secret", JwtOptions{ExpiresIn: time.Hour})
	if err != nil {
		t.Fatal(err)
	}
	claims, err := VerifyJwt(token, "secret", JwtOptions{})
	if err != nil || claims.Subject != "u1" || claims.Extra["role"] != "admin" {
		t.Fatalf("claims = %+v, %v", claims, err)
	}
}

func TestJwtRejectsTamperingAndNone(t *testing.T) {
	token, err := SignJwt(Claims{Subject: "u1"}, "secret", JwtOptions{ExpiresIn: time.Minute})
	if err != nil {
		t.Fatal(err)
	}
	if _, err := VerifyJwt(token+"x", "secret", JwtOptions{}); err == nil {
		t.Fatal("tampered token was accepted")
	}
	if _, err := VerifyJwt(token, "other", JwtOptions{}); err == nil {
		t.Fatal("wrong secret was accepted")
	}
	header := base64.RawURLEncoding.EncodeToString([]byte(`{"alg":"none","typ":"JWT"}`))
	payload, _ := json.Marshal(map[string]any{"sub": "u1"})
	none := header + "." + base64.RawURLEncoding.EncodeToString(payload) + "."
	if _, err := VerifyJwt(none, "secret", JwtOptions{}); err == nil {
		t.Fatal("alg none was accepted")
	}
}

func TestJwtExpiryAndGuard(t *testing.T) {
	past := time.Now().Add(-2 * time.Hour)
	token, err := SignJwt(Claims{Subject: "u1"}, "secret", JwtOptions{ExpiresIn: time.Minute, Now: past})
	if err != nil {
		t.Fatal(err)
	}
	if _, err := VerifyJwt(token, "secret", JwtOptions{}); err == nil {
		t.Fatal("expired token was accepted")
	}
	fresh, err := SignJwt(Claims{Subject: "u1"}, "secret", JwtOptions{ExpiresIn: time.Hour})
	if err != nil {
		t.Fatal(err)
	}
	guarded := JwtGuard("secret", JwtOptions{}, func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(204)
	})
	denied := httptest.NewRecorder()
	guarded(denied, httptest.NewRequest(http.MethodGet, "/private", nil))
	if denied.Code != 401 {
		t.Fatalf("missing token = %d", denied.Code)
	}
	ok := httptest.NewRecorder()
	req := httptest.NewRequest(http.MethodGet, "/private", nil)
	req.Header.Set("Authorization", "Bearer "+fresh)
	guarded(ok, req)
	if ok.Code != 204 {
		t.Fatalf("valid token = %d", ok.Code)
	}
}
