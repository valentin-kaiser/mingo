prod: install-dependencies bundle-frontend remove-placeholder copy-frontend build-executable clean-project recreate-placeholder
run: install-dependencies clean-project bundle-frontend copy-frontend run-development
clean: clean-project recreate-placeholder

# Install dependencies for backend and frontend
install-dependencies:
	cd ./application/backend && go mod tidy
	cd ./application/frontend && npm install

bundle-frontend:
	cd ./application/frontend && npm run build

remove-placeholder:
	rm -f ./application/backend/static/PLACEHOLDER

# Copy frontend files to static folder
copy-frontend:
	cp -r ./application/frontend/public/* ./application/backend/static/

# Build Golang executable from backend
build-executable:
	$(MAKE) prod -C application/backend/

# Remove frontend from backend after build
clean-project:
	rm -rf ./application/backend/static/*
	rm -rf ./application/frontend/dist/*

recreate-placeholder:
	touch ./application/backend/static/PLACEHOLDER

run-development:
	$(MAKE) run -C application/backend/

# Generate the Go and TypeScript code of the protobuf files in a container
.PHONY: proto
proto:
	docker run --rm -v "$(CURDIR):/app" -w /app/proto --entrypoint sh ghcr.io/valentin-kaiser/protocdock:latest -c 'mkdir -p /tmp/go /tmp/ts /app/application/backend/pkg/proto/api /app/application/frontend/src/gen/mingo && protoc -I . --go_out=/tmp/go --go_opt=module=github.com/valentin-kaiser/mingo/pkg/proto --go-jrpc_out=/tmp/go --go-jrpc_opt=module=github.com/valentin-kaiser/mingo/pkg/proto --plugin=/usr/lib/node_modules/ts-proto/protoc-gen-ts_proto --ts_proto_out=/tmp/ts --ts_proto_opt=esModuleInterop=true,useJsonName=true,outputServices=none,outputJsonMethods=true,outputEncodeMethods=false,outputPartialMethods=false,enumsAsLiterals=true $$(find mingo -name "*.proto" | sort) && cp -r /tmp/go/api/. /app/application/backend/pkg/proto/api/ && cp -r /tmp/ts/mingo/. /app/application/frontend/src/gen/mingo/'
