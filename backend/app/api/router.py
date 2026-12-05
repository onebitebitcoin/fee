from fastapi import APIRouter

from backend.app.api.routes import admin, board, chat, crawl_runs, exchanges, health, market, news, service_overrides, stats

api_router = APIRouter()
api_router.include_router(health.router, tags=['health'])
api_router.include_router(exchanges.router, prefix='/exchanges', tags=['exchanges'])
api_router.include_router(market.router, prefix='/market', tags=['market'])
api_router.include_router(crawl_runs.router, prefix='/crawl-runs', tags=['crawl-runs'])
api_router.include_router(stats.router, prefix='/stats', tags=['stats'])
api_router.include_router(chat.router, prefix='/chat', tags=['chat'])
api_router.include_router(admin.router, prefix='/admin', tags=['admin'])
api_router.include_router(board.router, prefix='/board', tags=['board'])
api_router.include_router(news.router, prefix='/news', tags=['news'])
api_router.include_router(service_overrides.router, prefix='/admin', tags=['admin'])
