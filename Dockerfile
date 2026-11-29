FROM node:22-alpine

RUN apk add --no-cache python3 py3-reportlab \
    && python3 -c "from reportlab.graphics.barcode.qr import QrCodeWidget; from reportlab.graphics.shapes import Drawing; from reportlab.graphics import renderSVG; d=Drawing(100,100); d.add(QrCodeWidget('https://www.nfce.fazenda.sp.gov.br/qrcode')); assert renderSVG.drawToString(d)"

WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev
COPY . .

ENV NODE_ENV=production
ENV TORTELAPLUS_LOCAL_PDF_PYTHON=/usr/bin/python3
ENV TORTELAPLUS_NFCE_HTML_PRINT=true
EXPOSE 4173
CMD ["node", "server.js"]
