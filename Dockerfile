# Bun installs the dependencies and runs the program. The final image has no Node, npm or build tools.
FROM oven/bun:1.5.0-alpine@sha256:7e147893b5d516a55e86dddb9e2613c9ff255533f43d88ae870f5fc86e897645 AS build
WORKDIR /app
COPY package.json bun.lock ./
# sharp only resizes images, which the site does not do. Type declarations and source maps are not used at run time.
RUN bun install --frozen-lockfile --production --ignore-scripts \
 && rm -rf node_modules/@img node_modules/sharp \
 && find node_modules -name '*.d.ts' -delete -o -name '*.d.mts' -delete -o -name '*.map' -delete
# The files keep the permissions of the checkout, and any user has to be able to read them.
COPY . /program
RUN chmod -R a+rX /program && chmod a+x /program/bin/modxigen.ts

FROM alpine:3.25
# Graphviz draws the diagrams and needs a font to measure their text.
RUN apk add --no-cache doxygen graphviz font-dejavu libstdc++ libgcc && fc-cache -f
COPY --from=build /usr/local/bin/bun /usr/local/bin/bun
COPY --from=build /app/node_modules /app/node_modules
COPY --from=build /program /app
RUN ln -s /app/bin/modxigen.ts /usr/local/bin/modxigen
# With -u the user may not exist in the image and have no home folder.
ENV HOME=/tmp MODXIGEN_OUT=/dist ASTRO_TELEMETRY_DISABLED=1
WORKDIR /src
ENTRYPOINT ["modxigen"]
