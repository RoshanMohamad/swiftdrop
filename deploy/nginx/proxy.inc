    proxy_http_version 1.1;
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    # Preserve the trusted host reverse proxy's client IP and original HTTPS scheme.
    proxy_set_header X-Forwarded-For $client_forwarded_for;
    proxy_set_header X-Forwarded-Proto $client_forwarded_proto;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection $connection_upgrade;
