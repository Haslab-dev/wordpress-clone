package http

import (
	"path/filepath"

	kilatgo "github.com/Haslab-dev/KilatGo"
	kilatmw "github.com/Haslab-dev/KilatGo/middleware"
	"github.com/Haslab-dev/wordpress-clone/adapters/go/internal/app"
	"github.com/Haslab-dev/wordpress-clone/adapters/go/internal/http/handlers"
	"github.com/Haslab-dev/wordpress-clone/adapters/go/internal/http/middleware"
)

func NewRouter(authSvc *app.AuthService, api *handlers.APIHandlers, web *handlers.WebHandlers, publicDir string) *kilatgo.App {
	r := kilatgo.New()
	r.Use(middleware.OptionalAuth(authSvc))

	// Static assets (/admin & /web-assets)
	r.Static("/admin", filepath.Join(publicDir, "admin"))
	r.Static("/web-assets", filepath.Join(publicDir, "web-assets"))

	// API Route Group
	apiGroup := r.Group("/api", kilatmw.CORS())
	apiGroup.GET("/health", api.Health)
	apiGroup.GET("/site", api.SiteInfo)

	authGroup := apiGroup.Group("/auth")
	authGroup.GET("/status", api.AuthStatus)
	authGroup.POST("/setup", api.AuthSetup)
	authGroup.POST("/login", api.AuthLogin)
	authGroup.GET("/me", api.AuthMe, middleware.RequireAuth())

	contentsGroup := apiGroup.Group("/contents")
	contentsGroup.GET("/", api.ListContents)
	contentsGroup.GET("/by-slug/:slug", api.GetContentBySlug)
	contentsGroup.GET("/:id", api.GetContentByID)
	contentsGroup.POST("/", api.CreateContent, middleware.RequireAuth())
	contentsGroup.PATCH("/:id", api.UpdateContent, middleware.RequireAuth())
	contentsGroup.DELETE("/:id", api.DeleteContent, middleware.RequireAuth())

	mediaGroup := apiGroup.Group("/media")
	mediaGroup.GET("/", api.ListMedia)
	mediaGroup.POST("/upload", api.UploadMedia, middleware.RequireAuth())
	mediaGroup.GET("/file/*", api.ServeMediaFile)

	apiGroup.GET("/menus/:location", api.GetMenu)
	apiGroup.PUT("/menus/:location", api.PutMenu, middleware.RequireAuth())
	apiGroup.GET("/settings/options", api.GetOptions)
	apiGroup.PUT("/settings/options", api.PutOptions, middleware.RequireAuth())

	commerceGroup := apiGroup.Group("/commerce")
	commerceGroup.GET("/products", api.ListProducts)
	commerceGroup.POST("/products", api.CreateProduct, middleware.RequireAuth())

	// SEO & Public SSR
	r.GET("/sitemap.xml", web.SitemapXML)
	r.GET("/robots.txt", web.RobotsTXT)
	r.GET("/", web.Home)
	r.GET("/shop", web.Shop)
	r.GET("/:slug", web.Slug)
	r.GET("/*", web.Slug)

	return r
}
