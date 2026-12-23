package main

const projectName = "Kitsune"

// Generated blank projects start with application pages and infrastructure.
var exampleFeatures = true

// projectModules binds application-specific loaders and actions to route.json.
func (app *application) projectModules() map[string]pageModule {
	return nil
}

// projectMiddleware binds HTTP middleware names used by route.json.
func (app *application) projectMiddleware() map[string]routeMiddleware {
	return nil
}
