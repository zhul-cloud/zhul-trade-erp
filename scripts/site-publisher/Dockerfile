# Site publisher (openspec website-publish). Playwright's image already carries Node and
# Chromium; the version matches the site repos' erp/package.json so verify.js behaves the
# same here and on a developer machine.
FROM mcr.microsoft.com/playwright:v1.58.2-noble

RUN apt-get update \
 && apt-get install -y --no-install-recommends git rsync openssh-client \
 && rm -rf /var/lib/apt/lists/* \
 && npm install -g playwright@1.58.2 \
 && npm cache clean --force \
 && mkdir -p /work /app \
 && chown pwuser:pwuser /work

# Site repos do not commit erp/node_modules; their verify.js finds Playwright here.
ENV NODE_PATH=/usr/lib/node_modules \
    SITE_PUBLISHER_WORK=/work \
    SITE_PUBLISHER_PORT=8910

WORKDIR /app
COPY package.json ./
COPY src ./src
USER pwuser
EXPOSE 8910
# 部署脚本等每个容器变成 healthy；没有健康检查时状态一直是 running，v1.52.0 部署因此判为失败
HEALTHCHECK --interval=15s --timeout=3s --start-period=10s --retries=3 \
    CMD node -e "fetch('http://127.0.0.1:'+(process.env.SITE_PUBLISHER_PORT||8910)+'/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
CMD ["node", "src/server.js"]
