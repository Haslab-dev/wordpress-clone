package middleware

import (
	"strings"

	kilatgo "github.com/Haslab-dev/KilatGo"
	"github.com/Haslab-dev/wordpress-clone/adapters/go/internal/app"
	"github.com/Haslab-dev/wordpress-clone/adapters/go/internal/domain"
)

const ContextUserKey = "wpc_user"

func OptionalAuth(authSvc *app.AuthService) kilatgo.Middleware {
	return func(c *kilatgo.Ctx) error {
		hdr := c.GetHeader("Authorization")
		if strings.HasPrefix(hdr, "Bearer ") {
			token := strings.TrimSpace(strings.TrimPrefix(hdr, "Bearer "))
			if user, err := authSvc.AuthenticateToken(token); err == nil {
				c.Locals(ContextUserKey, user)
			}
		}
		return c.Next()
	}
}

func RequireAuth() kilatgo.Middleware {
	return func(c *kilatgo.Ctx) error {
		if CurrentUser(c) == nil {
			return c.JSON(401, map[string]any{"error": "Authentication required"})
		}
		return c.Next()
	}
}

func CurrentUser(c *kilatgo.Ctx) *domain.User {
	u, _ := c.Locals(ContextUserKey).(*domain.User)
	return u
}

func CORS() kilatgo.Middleware {
	return func(c *kilatgo.Ctx) error {
		c.SetHeader("Access-Control-Allow-Origin", "*")
		c.SetHeader("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, PATCH, OPTIONS, HEAD")
		c.SetHeader("Access-Control-Allow-Headers", "Content-Type, Authorization, X-Request-ID")
		if strings.EqualFold(c.Method(), "OPTIONS") {
			return c.Status(204).SendString("")
		}
		return c.Next()
	}
}
