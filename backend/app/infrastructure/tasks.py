from celery import Celery

from app.config import get_service_settings

celery = Celery("nyxara_fit", broker=get_service_settings().redis_url)
