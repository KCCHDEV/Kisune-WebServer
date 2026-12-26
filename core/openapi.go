package core

import (
	"net/http"
	"strings"
)

func (site *site) openAPI(w http.ResponseWriter, r *http.Request) {
	type object = map[string]any
	paths := object{}
	for _, endpoint := range []struct {
		method, path, summary, success string
		statuses                       []string
	}{
		{"get", "/api/hello", "ทักทาย", "200", nil},
		{"get", "/api/users", "รายการผู้ใช้", "200", nil},
		{"post", "/api/users", "สร้างผู้ใช้", "201", []string{"400", "409", "413", "422"}},
		{"get", "/api/users/{id}", "อ่านข้อมูลผู้ใช้", "200", []string{"404", "422"}},
		{"delete", "/api/users/{id}", "ลบผู้ใช้", "200", []string{"404", "422"}},
		{"get", "/api/me", "อ่าน session", "200", nil},
		{"post", "/api/me", "ตั้งชื่อใน session", "200", []string{"400", "413", "422"}},
		{"delete", "/api/me", "ออกจาก session", "200", nil},
		{"get", "/api/cache", "สถิติ cache", "200", nil},
		{"get", "/api/admin/stats", "สถิติผู้ใช้และเซิร์ฟเวอร์", "200", []string{"401"}},
		{"get", "/api/admin/system", "ข้อมูลเซิร์ฟเวอร์", "200", []string{"401"}},
		{"get", "/api/admin/jobs", "คิวงานและ cron", "200", []string{"401"}},
		{"delete", "/api/admin/cache", "ล้าง cache", "200", []string{"401"}},
		{"post", "/api/admin/cache/revalidate", "ล้าง cache ตามพาธหรือแท็ก", "200", []string{"400", "401", "413", "422"}},
		{"get", "/api/bench/text", "ข้อความตัวอย่าง", "200", nil},
		{"get", "/api/bench/json", "JSON ตัวอย่าง", "200", nil},
		{"get", "/api/bench/db", "อ่านสินค้า SQLite", "200", nil},
		{"get", "/api/bench/html", "ตารางสินค้า HTML", "200", nil},
		{"get", "/api/bench/cached", "ตารางสินค้าจาก cache", "200", nil},
		{"get", "/api/bench/info", "ข้อมูลเครื่องที่รัน Go", "200", nil},
		{"get", "/api/bench/inprocess", "ทดสอบใน process", "200", []string{"422", "429"}},
	} {
		if !site.project.Examples && endpoint.path != "/api/hello" && endpoint.path != "/api/me" && endpoint.path != "/api/cache" && !strings.HasPrefix(endpoint.path, "/api/admin/") {
			continue
		}
		responses := object{}
		for _, status := range append([]string{endpoint.success}, endpoint.statuses...) {
			responses[status] = object{"description": status}
		}
		operation := object{"summary": endpoint.summary, "responses": responses}
		switch {
		case endpoint.path == "/api/hello":
			operation["parameters"] = []object{{"name": "name", "in": "query", "schema": object{"type": "string"}}}
		case endpoint.path == "/api/bench/inprocess":
			operation["parameters"] = []object{{"name": "n", "in": "query", "schema": object{"type": "integer", "minimum": 1000, "maximum": 200000, "default": 50000}}}
		case strings.HasSuffix(endpoint.path, "/{id}"):
			operation["parameters"] = []object{{"name": "id", "in": "path", "required": true, "schema": object{"type": "integer", "minimum": 1}}}
		}
		switch {
		case endpoint.path == "/api/admin/cache/revalidate":
			operation["requestBody"] = object{"required": true, "content": object{"application/json": object{
				"schema": object{"type": "object", "properties": object{
					"path": object{"type": "string", "example": "/docs/todos"},
					"tag":  object{"type": "string", "example": "todos"},
				}, "oneOf": []object{{"required": []string{"path"}}, {"required": []string{"tag"}}}},
			}}}
		case endpoint.method == "post":
			properties := object{"name": object{"type": "string", "minLength": 1}}
			required := []string{"name"}
			if endpoint.path == "/api/users" {
				properties["email"] = object{"type": "string", "format": "email"}
				required = append(required, "email")
			} else {
				properties["name"].(object)["maxLength"] = 30
			}
			operation["requestBody"] = object{"required": true, "content": object{"application/json": object{
				"schema": object{"type": "object", "required": required, "properties": properties},
			}}}
		}
		if strings.HasPrefix(endpoint.path, "/api/admin/") {
			operation["security"] = []object{{"apiKey": []string{}}}
		}
		if paths[endpoint.path] == nil {
			paths[endpoint.path] = object{}
		}
		paths[endpoint.path].(object)[endpoint.method] = operation
	}
	writeJSON(w, 200, object{
		"openapi": "3.0.3", "info": object{"title": site.project.Name + " API", "version": "1.0.0"}, "paths": paths,
		"components": object{"securitySchemes": object{"apiKey": object{"type": "apiKey", "name": "X-API-Key", "in": "header"}}},
	})
}
