FROM node:22-alpine
WORKDIR /app
COPY proxy.js ./
COPY public ./public
ENV PORT=8080
EXPOSE 8080
CMD ["node","proxy.js"]
