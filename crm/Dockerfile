# Servidor do CRM. Montar a partir da pasta crm/: docker build -t crm .
FROM node:22-slim
WORKDIR /crm
COPY servidor/package.json servidor/package-lock.json servidor/
RUN cd servidor && npm ci --omit=dev
COPY motor motor
COPY servidor servidor
USER node
ENV PORT=3400
EXPOSE 3400
CMD ["node", "servidor/index.js"]
