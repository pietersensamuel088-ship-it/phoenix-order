FROM python:3.12-slim
WORKDIR /app
COPY requirements.txt requirements-platform.txt ./
RUN pip install --no-cache-dir -r requirements.txt -r requirements-platform.txt
COPY . .
CMD ["python", "bot.py"]
